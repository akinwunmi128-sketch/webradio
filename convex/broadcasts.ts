import { ConvexError, v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import {
  internalMutation,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { REPLAY_WINDOW_MS } from "./schema";

const CODE_LENGTH = 7;
const MIN_CODE = 1_000_000;
const MAX_CODE = 9_999_999;
const MAX_CODE_ATTEMPTS = 25;

async function generateUniqueCode(ctx: Pick<QueryCtx, "db">): Promise<string> {
  for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
    const code = String(
      Math.floor(MIN_CODE + Math.random() * (MAX_CODE - MIN_CODE + 1)),
    ).padStart(CODE_LENGTH, "0");
    const existing = await ctx.db
      .query("broadcasts")
      .withIndex("by_code", (q) => q.eq("code", code))
      .first();
    if (!existing) return code;
  }
  throw new ConvexError("Could not generate a unique broadcast code. Try again.");
}

const visibilityValidator = v.union(v.literal("public"), v.literal("private"));
const qualityValidator = v.union(
  v.literal("low"),
  v.literal("standard"),
  v.literal("high"),
);

/** Create/schedule a broadcast with a unique 7-digit code and zeroed analytics. */
export const create = mutation({
  args: {
    title: v.string(),
    description: v.string(),
    scheduledFor: v.number(),
    quality: qualityValidator,
    fallbackUrl: v.string(),
    thumbnailUrl: v.optional(v.string()),
    liveVisibility: v.optional(visibilityValidator),
    postStreamVisibility: v.optional(visibilityValidator),
    eqLow: v.optional(v.number()),
    eqMid: v.optional(v.number()),
    eqHigh: v.optional(v.number()),
    playbackSpeed: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const code = await generateUniqueCode(ctx);

    const broadcastId = await ctx.db.insert("broadcasts", {
      code,
      title: args.title,
      description: args.description,
      scheduledFor: args.scheduledFor,
      status: "scheduled",
      quality: args.quality,
      fallbackUrl: args.fallbackUrl,
      thumbnailUrl: args.thumbnailUrl,
      liveVisibility: args.liveVisibility ?? "public",
      postStreamVisibility: args.postStreamVisibility ?? "public",
      eqLow: args.eqLow ?? 0,
      eqMid: args.eqMid ?? 0,
      eqHigh: args.eqHigh ?? 0,
      playbackSpeed: args.playbackSpeed ?? 1,
      createdAt: now,
    });

    await ctx.db.insert("analytics", {
      broadcastId,
      peakListeners: 0,
      totalUniqueListeners: 0,
      messageCount: 0,
      likeCount: 0,
      shareCount: 0,
      replayCount: 0,
      downloadCount: 0,
    });

    return { broadcastId, code };
  },
});

type SettingsInput = {
  code: string;
  title?: string;
  description?: string;
  thumbnailUrl?: string;
  liveVisibility?: "public" | "private";
  postStreamVisibility?: "public" | "private";
  quality?: "low" | "standard" | "high";
  eqLow?: number;
  eqMid?: number;
  eqHigh?: number;
  playbackSpeed?: number;
};

function validateEq(value: number | undefined, label: string) {
  if (value !== undefined && (value < -12 || value > 12)) {
    throw new ConvexError(`${label} must be between -12 and +12 dB`);
  }
}

async function applySettings(ctx: MutationCtx, args: SettingsInput) {
  const broadcast = await ctx.db
    .query("broadcasts")
    .withIndex("by_code", (q) => q.eq("code", args.code))
    .first();

  if (!broadcast) {
    throw new ConvexError(`Broadcast ${args.code} not found`);
  }

  validateEq(args.eqLow, "eqLow");
  validateEq(args.eqMid, "eqMid");
  validateEq(args.eqHigh, "eqHigh");
  if (
    args.playbackSpeed !== undefined &&
    (args.playbackSpeed < 0.5 || args.playbackSpeed > 2)
  ) {
    throw new ConvexError("playbackSpeed must be between 0.5x and 2x");
  }

  const patch: Partial<Doc<"broadcasts">> = {};
  if (args.title !== undefined) patch.title = args.title;
  if (args.description !== undefined) patch.description = args.description;
  if (args.thumbnailUrl !== undefined) {
    patch.thumbnailUrl = args.thumbnailUrl || undefined;
  }
  if (args.liveVisibility !== undefined) patch.liveVisibility = args.liveVisibility;
  if (args.postStreamVisibility !== undefined) {
    patch.postStreamVisibility = args.postStreamVisibility;
  }
  if (args.quality !== undefined) patch.quality = args.quality;
  if (args.eqLow !== undefined) patch.eqLow = args.eqLow;
  if (args.eqMid !== undefined) patch.eqMid = args.eqMid;
  if (args.eqHigh !== undefined) patch.eqHigh = args.eqHigh;
  if (args.playbackSpeed !== undefined) patch.playbackSpeed = args.playbackSpeed;

  await ctx.db.patch(broadcast._id, patch);
  return broadcast._id;
}

/** Update broadcast settings (metadata, thumbnails, privacy, quality, EQ, speed) at any time, even while live. */
export const updateSettings = mutation({
  args: {
    code: v.string(),
    title: v.optional(v.string()),
    description: v.optional(v.string()),
    thumbnailUrl: v.optional(v.string()),
    liveVisibility: v.optional(visibilityValidator),
    postStreamVisibility: v.optional(visibilityValidator),
    quality: v.optional(qualityValidator),
    eqLow: v.optional(v.number()),
    eqMid: v.optional(v.number()),
    eqHigh: v.optional(v.number()),
    playbackSpeed: v.optional(v.number()),
  },
  handler: (ctx, args) => applySettings(ctx, args),
});

/** Quick privacy toggle helper for live and post-stream visibility. */
export const updateVisibility = mutation({
  args: {
    code: v.string(),
    liveVisibility: v.optional(visibilityValidator),
    postStreamVisibility: v.optional(visibilityValidator),
  },
  handler: (ctx, args) => applySettings(ctx, args),
});

/** List all broadcasts, newest first. */
export const list = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("broadcasts").order("desc").collect();
  },
});

/** Look up a broadcast by its 7-digit shareable code. */
export const getByCode = query({
  args: { code: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("broadcasts")
      .withIndex("by_code", (q) => q.eq("code", args.code))
      .first();
  },
});

/**
 * Advance the broadcast lifecycle: scheduled -> live -> ended (-> expired).
 * Ending a broadcast sets endedAt and expiresAt = endedAt + 21 days.
 */
export const updateStatus = mutation({
  args: {
    code: v.string(),
    status: v.union(
      v.literal("scheduled"),
      v.literal("live"),
      v.literal("ended"),
      v.literal("expired"),
    ),
  },
  handler: async (ctx, args) => {
    const broadcast = await ctx.db
      .query("broadcasts")
      .withIndex("by_code", (q) => q.eq("code", args.code))
      .first();

    if (!broadcast) {
      throw new ConvexError(`Broadcast ${args.code} not found`);
    }

    const { status: current } = broadcast;
    const next = args.status;

    if (current === next) return broadcast._id;

    const allowed: Record<string, string[]> = {
      scheduled: ["live"],
      live: ["ended"],
      ended: ["expired"],
      expired: [],
    };

    if (!allowed[current]?.includes(next)) {
      throw new ConvexError(`Cannot transition from "${current}" to "${next}"`);
    }

    const now = Date.now();
    const patch: Partial<typeof broadcast> = { status: next };

    if (next === "live") {
      patch.startedAt = now;
    } else if (next === "ended") {
      patch.endedAt = now;
      patch.expiresAt = now + REPLAY_WINDOW_MS;
    }

    await ctx.db.patch(broadcast._id, patch);
    return broadcast._id;
  },
});

/** Attach the uploaded replay recording URL to a broadcast. */
export const saveRecordingUrl = mutation({
  args: {
    code: v.string(),
    recordingUrl: v.string(),
  },
  handler: async (ctx, args) => {
    const broadcast = await ctx.db
      .query("broadcasts")
      .withIndex("by_code", (q) => q.eq("code", args.code))
      .first();

    if (!broadcast) {
      throw new ConvexError(`Broadcast ${args.code} not found`);
    }

    await ctx.db.patch(broadcast._id, { recordingUrl: args.recordingUrl });
    return broadcast._id;
  },
});

/**
 * Daily cron: expire ended broadcasts whose 21-day replay window has passed,
 * delete their stored recordings, and clear replay URLs.
 */
export const expireOldBroadcasts = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const expired = await ctx.db
      .query("broadcasts")
      .withIndex("by_status_expiresAt", (q) =>
        q.eq("status", "ended").lte("expiresAt", now),
      )
      .collect();

    for (const broadcast of expired) {
      if (broadcast.recordingStorageId) {
        try {
          await ctx.storage.delete(broadcast.recordingStorageId);
        } catch {
          // Storage file may already be gone; still expire the broadcast.
        }
      }
      await ctx.db.patch(broadcast._id, {
        status: "expired",
        recordingUrl: undefined,
        recordingStorageId: undefined,
      });
    }

    return expired.length;
  },
});
