import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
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
const RESERVED_CODES = new Set(["admin", "api", "login", "studio", "broadcast", "station", "signin", "signout"]);

function normalizeCustomCode(input: string) {
  const code = input.trim().toLowerCase().replace(/\s+/g, "-");
  if (code.length < 3 || code.length > 40 || !/^[a-z0-9-]+$/.test(code)) {
    throw new ConvexError("Link code must be 3–40 characters using letters, numbers, or hyphens.");
  }
  if (RESERVED_CODES.has(code)) throw new ConvexError("That link code is reserved. Choose another.");
  return code;
}

async function ensureCodeAvailable(ctx: Pick<QueryCtx, "db">, code: string, exceptId?: Id<"broadcasts">) {
  const existing = await ctx.db.query("broadcasts").withIndex("by_code", (q) => q.eq("code", code)).first();
  if (existing && existing._id !== exceptId) throw new ConvexError("That link code is already in use by another broadcast.");
  const station = await ctx.db.query("stations").withIndex("by_slug", (q) => q.eq("slug", code)).first();
  if (station) throw new ConvexError("That link code is already in use by a station.");
}

async function generateUniqueCode(ctx: Pick<QueryCtx, "db">): Promise<string> {
  for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
    const code = String(
      Math.floor(MIN_CODE + Math.random() * (MAX_CODE - MIN_CODE + 1)),
    ).padStart(CODE_LENGTH, "0");
    const existing = await ctx.db
      .query("broadcasts")
      .withIndex("by_code", (q) => q.eq("code", code))
      .first();
    if (!existing && !RESERVED_CODES.has(code) && !(await ctx.db.query("stations").withIndex("by_slug", (q) => q.eq("slug", code)).first())) return code;
  }
  throw new ConvexError("Could not generate a unique broadcast code. Try again.");
}

const visibilityValidator = v.union(v.literal("public"), v.literal("private"));
const qualityValidator = v.union(
  v.literal("low"),
  v.literal("standard"),
  v.literal("high"),
);
const modeValidator = v.union(v.literal("live"), v.literal("premiere"));

async function requireAuthUser(ctx: QueryCtx | MutationCtx) {
  const userId = await getAuthUserId(ctx);
  if (!userId) {
    throw new ConvexError("Authentication required");
  }
  return userId;
}

export async function requireBroadcastOwner(ctx: QueryCtx | MutationCtx, code: string) {
  const userId = await requireAuthUser(ctx);
  const broadcast = await ctx.db
    .query("broadcasts")
    .withIndex("by_code", (q) => q.eq("code", code))
    .first();

  if (!broadcast) {
    throw new ConvexError(`Broadcast ${code} not found`);
  }
  if (broadcast.ownerId !== userId) {
    throw new ConvexError("You do not have permission to manage this broadcast");
  }
  return { userId, broadcast };
}

/** Create/schedule a broadcast with a unique 7-digit code and zeroed analytics. */
export const create = mutation({
  args: {
    title: v.string(),
    description: v.string(),
    customCode: v.optional(v.string()),
    spotifyUrl: v.optional(v.string()),
    scheduledFor: v.number(),
    autoStart: v.optional(v.boolean()),
    quality: qualityValidator,
    fallbackUrl: v.optional(v.string()),
    thumbnailUrl: v.optional(v.string()),
    liveVisibility: v.optional(visibilityValidator),
    postStreamVisibility: v.optional(visibilityValidator),
    eqLow: v.optional(v.number()),
    eqMid: v.optional(v.number()),
    eqHigh: v.optional(v.number()),
    playbackSpeed: v.optional(v.number()),
    broadcastMode: v.optional(modeValidator),
    premiereStorageId: v.optional(v.id("_storage")),
    premiereDurationMs: v.optional(v.number()),
    allowDownload: v.optional(v.boolean()),
    isPrivate: v.optional(v.boolean()),
    stationId: v.optional(v.id("stations")),
    announcement: v.optional(v.string()),
    announcementScope: v.optional(v.union(v.literal("event"), v.literal("station"))),
    announcementDurationMode: v.optional(v.union(v.literal("permanent"), v.literal("temporary"))),
    announcementDurationMs: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const ownerId = await requireAuthUser(ctx);
    const now = Date.now();
    const customCode = args.customCode?.trim() ? normalizeCustomCode(args.customCode) : undefined;
    if (customCode) await ensureCodeAvailable(ctx, customCode);
    const code = customCode ?? (await generateUniqueCode(ctx));
    const isPrivate =
      args.isPrivate ??
      (args.liveVisibility === "private" ||
        args.postStreamVisibility === "private");

    const broadcastId = await ctx.db.insert("broadcasts", {
      ownerId,
      stationId: args.stationId,
      code,
      liveRoomName: code,
      title: args.title,
      description: args.description,
      scheduledFor: args.scheduledFor,
      autoStart: args.autoStart ?? (args.broadcastMode === "premiere" || Boolean(args.spotifyUrl?.trim())),
      status: "scheduled",
      broadcastMode: args.broadcastMode ?? "live",
      isPrivate,
      allowDownload: args.allowDownload ?? false,
      premiereStorageId: args.premiereStorageId,
      premiereDurationMs: args.premiereDurationMs,
      quality: args.quality,
      fallbackUrl: args.fallbackUrl ?? "",
      thumbnailUrl: args.thumbnailUrl,
      spotifyUrl: args.spotifyUrl?.trim() || undefined,
      announcement: args.announcement?.trim() || undefined,
      announcementScope: args.announcement?.trim() ? "event" : undefined,
      announcementDurationMode: args.announcementDurationMode,
      announcementDurationMs: args.announcementDurationMs,
      liveVisibility: isPrivate ? "private" : (args.liveVisibility ?? "public"),
      postStreamVisibility: isPrivate
        ? "private"
        : (args.postStreamVisibility ?? "public"),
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

    if ((args.autoStart ?? (args.broadcastMode === "premiere" || Boolean(args.spotifyUrl?.trim()))) && args.scheduledFor > now) {
      await ctx.scheduler.runAt(args.scheduledFor, internal.broadcasts.startScheduledPremiere, { broadcastId, scheduledFor: args.scheduledFor });
    }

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
  isPrivate?: boolean;
  broadcastMode?: "live" | "premiere";
  allowDownload?: boolean;
  premiereStorageId?: Id<"_storage">;
  premiereDurationMs?: number;
  stationId?: Id<"stations">;
  quality?: "low" | "standard" | "high";
  eqLow?: number;
  eqMid?: number;
  eqHigh?: number;
  playbackSpeed?: number;
  announcement?: string;
  announcementScope?: "event" | "station";
  announcementDurationMode?: "permanent" | "temporary";
  announcementDurationMs?: number;
  spotifyUrl?: string;
  loop?: boolean;
};

function validateEq(value: number | undefined, label: string) {
  if (value !== undefined && (value < -12 || value > 12)) {
    throw new ConvexError(`${label} must be between -12 and +12 dB`);
  }
}

async function applySettings(ctx: MutationCtx, args: SettingsInput) {
  const { broadcast } = await requireBroadcastOwner(ctx, args.code);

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
  if (args.isPrivate !== undefined) {
    patch.isPrivate = args.isPrivate;
    const visibility = args.isPrivate ? "private" : "public";
    patch.liveVisibility = visibility;
    patch.postStreamVisibility = visibility;
  }
  if (args.broadcastMode !== undefined) patch.broadcastMode = args.broadcastMode;
  if (args.allowDownload !== undefined) patch.allowDownload = args.allowDownload;
  if (args.premiereStorageId !== undefined) {
    patch.premiereStorageId = args.premiereStorageId;
  }
  if (args.premiereDurationMs !== undefined) {
    patch.premiereDurationMs = args.premiereDurationMs;
  }
  if (args.stationId !== undefined) patch.stationId = args.stationId;
  if (args.quality !== undefined) patch.quality = args.quality;
  if (args.eqLow !== undefined) patch.eqLow = args.eqLow;
  if (args.eqMid !== undefined) patch.eqMid = args.eqMid;
  if (args.eqHigh !== undefined) patch.eqHigh = args.eqHigh;
  if (args.playbackSpeed !== undefined) patch.playbackSpeed = args.playbackSpeed;
  if (args.announcement !== undefined) patch.announcement = args.announcement.trim() || undefined;
  if (args.announcement !== undefined) patch.announcementScope = args.announcement.trim() ? "event" : undefined;
  if (args.announcementDurationMode !== undefined) patch.announcementDurationMode = args.announcementDurationMode;
  if (args.announcementDurationMs !== undefined) patch.announcementDurationMs = args.announcementDurationMs;
  if (args.spotifyUrl !== undefined) patch.spotifyUrl = args.spotifyUrl.trim() || undefined;
  if (args.loop !== undefined) patch.loop = args.loop;

  await ctx.db.patch(broadcast._id, patch);
  return broadcast._id;
}

/**
 * Instant "Go Live Now": create an active broadcast immediately with optional
 * title/description, or switch an existing scheduled/off-air broadcast straight
 * to live while preserving its 7-digit listener code.
 */
export const goLiveNow = mutation({
  args: {
    title: v.optional(v.string()),
    description: v.optional(v.string()),
    code: v.optional(v.string()),
    quality: v.optional(qualityValidator),
    broadcastMode: v.optional(modeValidator),
    allowDownload: v.optional(v.boolean()),
    isPrivate: v.optional(v.boolean()),
    overrideActive: v.optional(v.boolean()),
    premiereStorageId: v.optional(v.id("_storage")),
    stationId: v.optional(v.id("stations")),
    spotifyUrl: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const ownerId = await requireAuthUser(ctx);
    const now = Date.now();
    const title = args.title?.trim() || "Live Broadcast";
    const description = args.description?.trim() || "";
    const mode = args.broadcastMode ?? "live";
    const allowDownload = args.allowDownload ?? false;
    const isPrivate = args.isPrivate ?? false;
    const visibility = isPrivate ? "private" : "public";
    const stationId =
      args.stationId ??
      (await ctx.db
        .query("stations")
        .withIndex("by_userId", (q) => q.eq("userId", ownerId))
        .first())?._id;

    // Fetch owner's broadcasts once for override check and code reuse.
    const existing = await ctx.db
      .query("broadcasts")
      .withIndex("by_ownerId", (q) => q.eq("ownerId", ownerId))
      .order("desc")
      .collect();

    const activePremiere = existing.find(
      (b) => b.status === "live" && b.broadcastMode === "premiere",
    );
    if (activePremiere && mode === "live") {
      if (!args.overrideActive) {
        throw new ConvexError(
          "PREMIERE_ACTIVE: A premiere is currently playing. End it and go Live now?",
        );
      }
      await ctx.db.patch(activePremiere._id, {
        status: "ended",
        endedAt: now,
        expiresAt: now + REPLAY_WINDOW_MS,
      });
    }

    if (args.code) {
      const { broadcast } = await requireBroadcastOwner(ctx, args.code);
      if (broadcast.status === "live") {
        return { broadcastId: broadcast._id, code: broadcast.code, created: false };
      }
      if (broadcast.status === "expired") {
        throw new ConvexError("Cannot go live on an expired broadcast. Create a new one.");
      }
      await ctx.db.patch(broadcast._id, {
        status: "live",
        liveRoomName: broadcast.liveRoomName ?? broadcast.code,
        startedAt: now,
        scheduledFor: Math.min(broadcast.scheduledFor, now),
        endedAt: undefined,
        expiresAt: undefined,
        broadcastMode: mode,
        allowDownload,
        isPrivate,
        liveVisibility: visibility,
        postStreamVisibility: visibility,
        stationId: stationId ?? broadcast.stationId,
        ...(args.spotifyUrl !== undefined ? { spotifyUrl: args.spotifyUrl.trim() || undefined } : {}),
        ...(args.premiereStorageId ? { premiereStorageId: args.premiereStorageId } : {}),
        ...(args.title?.trim() ? { title } : {}),
        ...(args.description?.trim() ? { description } : {}),
      });
      return { broadcastId: broadcast._id, code: broadcast.code, created: false };
    }

    // Reuse the most recent non-expired off-air broadcast so its 7-digit code stays stable.
    const reusable = existing.find(
      (b) => b.status === "scheduled" || b.status === "ended",
    );

    if (reusable) {
      await ctx.db.patch(reusable._id, {
        status: "live",
        liveRoomName: reusable.liveRoomName ?? reusable.code,
        startedAt: now,
        scheduledFor: Math.min(reusable.scheduledFor, now),
        endedAt: undefined,
        expiresAt: undefined,
        broadcastMode: mode,
        allowDownload,
        isPrivate,
        liveVisibility: visibility,
        postStreamVisibility: visibility,
        stationId: stationId ?? reusable.stationId,
        ...(args.spotifyUrl !== undefined ? { spotifyUrl: args.spotifyUrl.trim() || undefined } : {}),
        ...(args.premiereStorageId ? { premiereStorageId: args.premiereStorageId } : {}),
        ...(args.title?.trim() || reusable.title === "Live Broadcast"
          ? { title }
          : {}),
        ...(args.description?.trim() ? { description } : {}),
        ...(args.quality ? { quality: args.quality } : {}),
      });
      return { broadcastId: reusable._id, code: reusable.code, created: false };
    }

    const code = await generateUniqueCode(ctx);
    const quality = args.quality ?? "standard";
    const broadcastId = await ctx.db.insert("broadcasts", {
      ownerId,
      stationId,
      code,
      liveRoomName: code,
      title,
      description,
      scheduledFor: now,
      status: "live",
      startedAt: now,
      broadcastMode: mode,
      isPrivate,
      allowDownload,
      premiereStorageId: args.premiereStorageId,
      spotifyUrl: args.spotifyUrl?.trim() || undefined,
      quality,
      fallbackUrl: "",
      liveVisibility: visibility,
      postStreamVisibility: visibility,
      eqLow: 0,
      eqMid: 0,
      eqHigh: 0,
      playbackSpeed: 1,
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

    return { broadcastId, code, created: true };
  },
});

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
    broadcastMode: v.optional(modeValidator),
    allowDownload: v.optional(v.boolean()),
    isPrivate: v.optional(v.boolean()),
    premiereStorageId: v.optional(v.id("_storage")),
    premiereDurationMs: v.optional(v.number()),
    stationId: v.optional(v.id("stations")),
    announcement: v.optional(v.string()),
    announcementScope: v.optional(v.union(v.literal("event"), v.literal("station"))),
    announcementDurationMode: v.optional(v.union(v.literal("permanent"), v.literal("temporary"))),
    announcementDurationMs: v.optional(v.number()),
    spotifyUrl: v.optional(v.string()),
    loop: v.optional(v.boolean()),
  },
  handler: (ctx, args) => applySettings(ctx, args),
});

/** Change the public route code for an owned scheduled or live broadcast. */
export const updateCode = mutation({
  args: { code: v.string(), newCode: v.string() },
  handler: async (ctx, args) => {
    const { broadcast } = await requireBroadcastOwner(ctx, args.code);
    const newCode = normalizeCustomCode(args.newCode);
    await ensureCodeAvailable(ctx, newCode, broadcast._id);
    await ctx.db.patch(broadcast._id, {
      code: newCode,
      ...(broadcast.status === "live"
        ? { liveRoomName: broadcast.liveRoomName ?? broadcast.code }
        : {}),
    });
    return { code: newCode };
  },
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

/** List broadcasts owned by the signed-in broadcaster, newest first. */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return [];
    return await ctx.db
      .query("broadcasts")
      .withIndex("by_ownerId", (q) => q.eq("ownerId", userId))
      .order("desc")
      .collect();
  },
});

/** Verify whether the signed-in user owns the broadcast for a given 7-digit code. */
export const verifyOwner = query({
  args: { code: v.string() },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return false;
    const broadcast = await ctx.db
      .query("broadcasts")
      .withIndex("by_code", (q) => q.eq("code", args.code.trim().toLowerCase()))
      .first();
    return Boolean(broadcast && broadcast.ownerId === userId);
  },
});

/** Look up a broadcast by its 7-digit shareable code (public listener query). */
export const getByCode = query({
  args: { code: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("broadcasts")
      .withIndex("by_code", (q) => q.eq("code", args.code.trim().toLowerCase()))
      .first()
      .then(async (broadcast) => {
        if (!broadcast) return broadcast;
        const station = broadcast.stationId ? await ctx.db.get(broadcast.stationId) : null;
        const withStationSlug = station ? { ...broadcast, stationSlug: station.slug, stationName: station.displayName, serverNow: Date.now() } : broadcast;
        if (broadcast.announcement || !station?.announcement) return withStationSlug;
        return {
          ...withStationSlug,
          announcement: station.announcement,
          announcementDurationMode: station.announcementDurationMode,
          announcementDurationMs: station.announcementDurationMs,
          announcementScope: "station" as const,
        };
      });
  },
});

async function promoteNextQueued(
  ctx: MutationCtx,
  stationId: Id<"stations"> | undefined,
  ownerId: Id<"users"> | undefined,
  now: number,
) {
  const candidates = stationId
    ? await ctx.db
        .query("broadcasts")
        .withIndex("by_stationId_status", (q) =>
          q.eq("stationId", stationId).eq("status", "queued"),
        )
        .collect()
    : ownerId
      ? (
          await ctx.db
            .query("broadcasts")
            .withIndex("by_ownerId", (q) => q.eq("ownerId", ownerId))
            .collect()
        ).filter((b) => b.status === "queued")
      : [];

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => a.scheduledFor - b.scheduledFor);
  const next = candidates[0];
  await ctx.db.patch(next._id, {
    status: "live",
    startedAt: now,
  });
  return next._id;
}

/**
 * Advance the broadcast lifecycle: scheduled -> (queued ->) live -> ended (-> expired).
 * Ending a broadcast sets endedAt, expiresAt = endedAt + 21 days, and auto-promotes
 * the next queued premiere on that station if one is waiting.
 */
export const updateStatus = mutation({
  args: {
    code: v.string(),
    status: v.union(
      v.literal("scheduled"),
      v.literal("queued"),
      v.literal("live"),
      v.literal("ended"),
      v.literal("expired"),
    ),
  },
  handler: async (ctx, args) => {
    const { broadcast } = await requireBroadcastOwner(ctx, args.code);

    const { status: current } = broadcast;
    const next = args.status;

    if (current === next) return broadcast._id;

    const allowed: Record<string, string[]> = {
      scheduled: ["live", "queued"],
      queued: ["live", "ended"],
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

    if (current === "live" && next === "ended") {
      await promoteNextQueued(ctx, broadcast.stationId, broadcast.ownerId, now);
    }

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
    const { broadcast } = await requireBroadcastOwner(ctx, args.code);

    await ctx.db.patch(broadcast._id, { recordingUrl: args.recordingUrl });
    return broadcast._id;
  },
});

/** Toggle the Off-Air Radio playlist for a broadcast (owner only). */
export const toggleFallbackAudio = mutation({
  args: { code: v.string(), enabled: v.boolean() },
  handler: async (ctx, args) => {
    const { broadcast } = await requireBroadcastOwner(ctx, args.code);
    await ctx.db.patch(broadcast._id, { fallbackEnabled: args.enabled });
    return broadcast._id;
  },
});

/** Toggle shuffle for the Off-Air Radio playlist (owner only). */
export const toggleFallbackShuffle = mutation({
  args: { code: v.string(), shuffle: v.boolean() },
  handler: async (ctx, args) => {
    const { broadcast } = await requireBroadcastOwner(ctx, args.code);
    await ctx.db.patch(broadcast._id, { fallbackShuffle: args.shuffle });
    return broadcast._id;
  },
});

/** Delete a broadcast owned by the signed-in broadcaster. */
export const remove = mutation({
  args: { code: v.string() },
  handler: async (ctx, args) => {
    const { broadcast } = await requireBroadcastOwner(ctx, args.code);
    if (broadcast.recordingStorageId) {
      try {
        await ctx.storage.delete(broadcast.recordingStorageId);
      } catch {
        // Ignore missing storage file during cleanup.
      }
    }
    if (broadcast.premiereStorageId) {
      try {
        await ctx.storage.delete(broadcast.premiereStorageId);
      } catch {
        // Ignore missing premiere file during cleanup.
      }
    }
    for (const track of broadcast.fallbackPlaylist ?? []) {
      try {
        await ctx.storage.delete(track.storageId);
      } catch {
        // Ignore missing playlist files during cleanup.
      }
    }
    const chatMessages = await ctx.db
      .query("messages")
      .withIndex("by_broadcastId", (q) => q.eq("broadcastId", broadcast._id))
      .collect();
    for (const message of chatMessages) {
      await ctx.db.delete(message._id);
    }
    const comments = await ctx.db
      .query("comments")
      .withIndex("by_broadcastId", (q) => q.eq("broadcastId", broadcast._id))
      .collect();
    for (const comment of comments) {
      await ctx.db.delete(comment._id);
    }
    await ctx.db.delete(broadcast._id);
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
      if (broadcast.premiereStorageId) {
        try {
          await ctx.storage.delete(broadcast.premiereStorageId);
        } catch {
          // Storage file may already be gone; still expire the broadcast.
        }
      }
      await ctx.db.patch(broadcast._id, {
        status: "expired",
        recordingUrl: undefined,
        recordingStorageId: undefined,
        premiereStorageId: undefined,
      });
    }

    return expired.length;
  },
});

/**
 * Minute cron: promote scheduled premieres whose start time has arrived.
 * If nothing is live on that station, start it immediately; otherwise mark it
 * as "queued" (ordered by scheduledFor) so it never cuts off the active stream.
 */
export const startScheduledPremieres = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const liveNow = await ctx.db
      .query("broadcasts")
      .withIndex("by_status_expiresAt", (q) => q.eq("status", "live"))
      .collect();
    const activeKeys = new Set<string>(
      liveNow
        .map((b) => (b.stationId ?? b.ownerId ?? "") as string)
        .filter(Boolean),
    );

    const due = (
      await ctx.db
        .query("broadcasts")
        .withIndex("by_status_expiresAt", (q) => q.eq("status", "scheduled"))
        .collect()
    )
      .filter(
        (b) =>
          b.broadcastMode === "premiere" &&
          b.autoStart !== false &&
          b.scheduledFor <= now &&
          b.premiereStorageId,
      )
      .sort((a, b) => a.scheduledFor - b.scheduledFor);

    let started = 0;
    let queued = 0;
    for (const broadcast of due) {
      const key = (broadcast.stationId ?? broadcast.ownerId ?? "") as string;
      if (key && activeKeys.has(key)) {
        await ctx.db.patch(broadcast._id, { status: "queued" });
        queued++;
      } else {
        await ctx.db.patch(broadcast._id, {
          status: "live",
          startedAt: now,
        });
        if (key) activeKeys.add(key);
        started++;
      }
    }
    return { started, queued };
  },
});

/** Precise scheduled start for an uploaded Premiere; the recurring cron remains a recovery path. */
export const startScheduledPremiere = internalMutation({
  args: { broadcastId: v.id("broadcasts"), scheduledFor: v.number() },
  handler: async (ctx, { broadcastId, scheduledFor }) => {
    const broadcast = await ctx.db.get(broadcastId);
    if (
      !broadcast || broadcast.status !== "scheduled" || broadcast.autoStart !== true ||
      broadcast.scheduledFor !== scheduledFor
    ) return "skipped";
    const now = Date.now();
    const siblings = broadcast.stationId
      ? await ctx.db.query("broadcasts").withIndex("by_stationId", q => q.eq("stationId", broadcast.stationId!)).collect()
      : broadcast.ownerId
        ? await ctx.db.query("broadcasts").withIndex("by_ownerId", q => q.eq("ownerId", broadcast.ownerId!)).collect()
        : [];
    if (siblings.some(b => b._id !== broadcast._id && b.status === "live")) {
      await ctx.db.patch(broadcast._id, { status: "queued" });
      return "queued";
    }
    await ctx.db.patch(broadcast._id, { status: "live", startedAt: now });
    return "started";
  },
});

/**
 * Public home experience: whatever public live event or premiere is active right
 * now (never a list of upcoming scheduled streams), plus claimed stations.
 */
export const getHomeExperience = query({
  args: {},
  handler: async (ctx) => {
    const active = (await ctx.db
      .query("broadcasts")
      .withIndex("by_status_expiresAt", (q) => q.eq("status", "live"))
      .collect())
      .filter((b) => b.isPrivate !== true && b.liveVisibility !== "private")
      .sort((a, b) => (b.startedAt ?? b.createdAt) - (a.startedAt ?? a.createdAt))[0];

    const stations = await ctx.db.query("stations").collect();
    const liveOwnerIds = new Set(
      (await ctx.db
        .query("broadcasts")
        .withIndex("by_status_expiresAt", (q) => q.eq("status", "live"))
        .collect())
        .filter((b) => b.isPrivate !== true && b.liveVisibility !== "private")
        .map((b) => b.ownerId),
    );

    return {
      featured: active
        ? {
            code: active.code,
            title: active.title,
            description: active.description,
            broadcastMode: active.broadcastMode ?? "live",
            startedAt: active.startedAt ?? null,
            allowDownload: active.allowDownload === true,
          }
        : null,
      stations: stations
        .sort((a, b) => {
          const aLive = liveOwnerIds.has(a.userId) ? 1 : 0;
          const bLive = liveOwnerIds.has(b.userId) ? 1 : 0;
          return bLive - aLive || a.displayName.localeCompare(b.displayName);
        })
        .slice(0, 24)
        .map((s) => ({
          slug: s.slug,
          displayName: s.displayName,
          bio: s.bio ?? null,
          isLive: liveOwnerIds.has(s.userId),
        })),
    };
  },
});
