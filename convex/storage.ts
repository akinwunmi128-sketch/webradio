import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { requireBroadcastOwner } from "./broadcasts";

// Convex storage IDs are opaque base64url-like strings without URL punctuation.
const STORAGE_ID_PATTERN = /^[A-Za-z0-9_-]{20,}$/;

type PlaylistOwner =
  | { kind: "station"; doc: Doc<"stations"> }
  | { kind: "broadcast"; doc: Doc<"broadcasts"> };

async function requirePlaylistOwner(
  ctx: MutationCtx,
  args: { code?: string; slug?: string },
): Promise<PlaylistOwner> {
  const userId = await getAuthUserId(ctx);
  if (!userId) throw new ConvexError("Authentication required");

  if (args.slug) {
    const station = await ctx.db
      .query("stations")
      .withIndex("by_slug", (q) => q.eq("slug", args.slug!))
      .first();
    if (!station) throw new ConvexError(`Station ${args.slug} not found`);
    if (station.userId !== userId) {
      throw new ConvexError("You do not own this station");
    }
    return { kind: "station", doc: station };
  }

  if (args.code) {
    const { broadcast } = await requireBroadcastOwner(ctx, args.code);
    return { kind: "broadcast", doc: broadcast };
  }

  throw new ConvexError("Provide a station slug or broadcast code");
}

function patchPlaylist(
  ctx: MutationCtx,
  owner: PlaylistOwner,
  patch: Pick<
    Partial<Doc<"stations"> & Doc<"broadcasts">>,
    "fallbackPlaylist" | "fallbackEnabled" | "fallbackShuffle"
  >,
) {
  if (owner.kind === "station") {
    return ctx.db.patch(owner.doc._id, {
      ...patch,
      updatedAt: Date.now(),
    });
  }
  return ctx.db.patch(owner.doc._id, patch);
}

/** Step 1 of uploading a thumbnail, replay, or premiere: get a short-lived upload URL. */
export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new ConvexError("Authentication required");
    }
    return await ctx.storage.generateUploadUrl();
  },
});

/** Step 2 of uploading a thumbnail: attach the uploaded storage ID to a broadcast. */
export const saveThumbnail = mutation({
  args: {
    code: v.string(),
    storageId: v.id("_storage"),
  },
  handler: async (ctx, args) => {
    const { broadcast } = await requireBroadcastOwner(ctx, args.code);
    await ctx.db.patch(broadcast._id, { thumbnailUrl: args.storageId });
    return broadcast._id;
  },
});

/**
 * Step 2 of uploading a replay recording: resolve its public URL and store both
 * the URL and storage ID on the broadcast so the expiry cron can delete the file.
 */
export const saveRecording = mutation({
  args: {
    broadcastId: v.id("broadcasts"),
    storageId: v.id("_storage"),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new ConvexError("Authentication required");
    }
    const broadcast = await ctx.db.get(args.broadcastId);
    if (!broadcast) {
      throw new ConvexError(`Broadcast ${args.broadcastId} not found`);
    }
    if (broadcast.ownerId !== userId) {
      throw new ConvexError("You do not have permission to save a recording for this broadcast");
    }

    const url = await ctx.storage.getUrl(args.storageId);
    if (!url) {
      throw new ConvexError("Uploaded recording is not available in storage");
    }

    // Delete any earlier recording file to avoid leaking storage on retries.
    if (broadcast.recordingStorageId && broadcast.recordingStorageId !== args.storageId) {
      await ctx.storage.delete(broadcast.recordingStorageId);
    }

    await ctx.db.patch(args.broadcastId, {
      recordingUrl: url,
      recordingStorageId: args.storageId,
    });

    return { broadcastId: args.broadcastId, recordingUrl: url };
  },
});

/** Attach a pre-uploaded premiere audio file to a scheduled or instant broadcast. */
export const savePremiereAudio = mutation({
  args: {
    code: v.string(),
    storageId: v.id("_storage"),
    durationMs: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const { broadcast } = await requireBroadcastOwner(ctx, args.code);
    if (
      broadcast.premiereStorageId &&
      broadcast.premiereStorageId !== args.storageId
    ) {
      try {
        await ctx.storage.delete(broadcast.premiereStorageId);
      } catch {
        // Ignore missing previous file.
      }
    }
    await ctx.db.patch(broadcast._id, {
      premiereStorageId: args.storageId,
      ...(args.durationMs !== undefined
        ? { premiereDurationMs: Math.max(0, args.durationMs) }
        : {}),
    });
    return broadcast._id;
  },
});

/** Public protected source for a premiere audio file (download URL only when allowed). */
export const getPremiereSource = query({
  args: { code: v.string() },
  handler: async (ctx, args) => {
    const broadcast = await ctx.db
      .query("broadcasts")
      .withIndex("by_code", (q) => q.eq("code", args.code))
      .first();
    if (!broadcast?.premiereStorageId) return null;

    const allowDownload = broadcast.allowDownload === true;
    return {
      streamUrl: `/api/fallback-stream/${broadcast.premiereStorageId}`,
      downloadUrl: allowDownload
        ? await ctx.storage.getUrl(broadcast.premiereStorageId)
        : null,
      allowDownload,
    };
  },
});

/** Quick status check for a broadcast's replay upload. */
export const getRecordingStatus = query({
  args: { code: v.string() },
  handler: async (ctx, args) => {
    const broadcast = await ctx.db
      .query("broadcasts")
      .withIndex("by_code", (q) => q.eq("code", args.code))
      .first();

    if (!broadcast) return null;

    return {
      status: broadcast.status,
      hasRecording: Boolean(broadcast.recordingUrl),
      recordingUrl: broadcast.recordingUrl ?? null,
      expiresAt: broadcast.expiresAt ?? null,
    };
  },
});

/** Append an uploaded audio track to a station's or broadcast's Off-Air Radio playlist. */
export const addFallbackTrack = mutation({
  args: {
    code: v.optional(v.string()),
    slug: v.optional(v.string()),
    storageId: v.id("_storage"),
    name: v.string(),
  },
  handler: async (ctx, args) => {
    const owner = await requirePlaylistOwner(ctx, args);
    const current = owner.doc.fallbackPlaylist ?? [];
    const nextOrder =
      current.length === 0 ? 0 : Math.max(...current.map((t) => t.order)) + 1;

    await patchPlaylist(ctx, owner, {
      fallbackPlaylist: [
        ...current,
        {
          storageId: args.storageId,
          name: args.name.trim() || "Untitled track",
          order: nextOrder,
        },
      ],
      fallbackEnabled: true,
    });
    return current.length + 1;
  },
});

/** Remove a track from the playlist and delete its file from Convex storage. */
export const removeFallbackTrack = mutation({
  args: {
    code: v.optional(v.string()),
    slug: v.optional(v.string()),
    storageId: v.id("_storage"),
  },
  handler: async (ctx, args) => {
    const owner = await requirePlaylistOwner(ctx, args);
    const remaining = (owner.doc.fallbackPlaylist ?? []).filter(
      (track) => track.storageId !== args.storageId,
    );

    try {
      await ctx.storage.delete(args.storageId);
    } catch {
      // Ignore missing file so the playlist entry is still removed.
    }

    await patchPlaylist(ctx, owner, {
      fallbackPlaylist: remaining.map((track, index) => ({
        ...track,
        order: index,
      })),
      fallbackEnabled: remaining.length > 0 ? owner.doc.fallbackEnabled : false,
    });
    return remaining.length;
  },
});

/** Reorder playlist tracks by their storage IDs (owner only). */
export const reorderFallbackPlaylist = mutation({
  args: {
    code: v.optional(v.string()),
    slug: v.optional(v.string()),
    orderedStorageIds: v.array(v.id("_storage")),
  },
  handler: async (ctx, args) => {
    const owner = await requirePlaylistOwner(ctx, args);
    const current = owner.doc.fallbackPlaylist ?? [];
    const byId = new Map(current.map((track) => [track.storageId, track]));

    if (
      args.orderedStorageIds.length !== current.length ||
      args.orderedStorageIds.some((id) => !byId.has(id))
    ) {
      throw new ConvexError("Playlist order must include every current track exactly once");
    }

    const reordered = args.orderedStorageIds.map((storageId, order) => ({
      ...byId.get(storageId)!,
      order,
    }));
    await patchPlaylist(ctx, owner, { fallbackPlaylist: reordered });
    return reordered.length;
  },
});

/** Toggle off-air playback for a station or broadcast (owner only). */
export const toggleFallbackAudio = mutation({
  args: {
    code: v.optional(v.string()),
    slug: v.optional(v.string()),
    enabled: v.boolean(),
  },
  handler: async (ctx, args) => {
    const owner = await requirePlaylistOwner(ctx, args);
    await patchPlaylist(ctx, owner, { fallbackEnabled: args.enabled });
    return owner.doc._id;
  },
});

/** Toggle shuffle for a station or broadcast playlist (owner only). */
export const toggleFallbackShuffle = mutation({
  args: {
    code: v.optional(v.string()),
    slug: v.optional(v.string()),
    shuffle: v.boolean(),
  },
  handler: async (ctx, args) => {
    const owner = await requirePlaylistOwner(ctx, args);
    await patchPlaylist(ctx, owner, { fallbackShuffle: args.shuffle });
    return owner.doc._id;
  },
});

/** Public playlist data for listeners: only proxy URLs, never raw Convex storage URLs. */
export const getFallbackPlaylist = query({
  args: { code: v.optional(v.string()), slug: v.optional(v.string()) },
  handler: async (ctx, args): Promise<{
    tracks: Array<{ id: string; name: string; streamUrl: string }>;
    enabled: boolean;
    shuffle: boolean;
  }> => {
    let playlist: Doc<"stations">["fallbackPlaylist"] | undefined;
    let enabled = false;
    let shuffle = false;

    if (args.slug) {
      const station = await ctx.db
        .query("stations")
        .withIndex("by_slug", (q) => q.eq("slug", args.slug!))
        .first();
      playlist = station?.fallbackPlaylist;
      enabled = station?.fallbackEnabled === true;
      shuffle = station?.fallbackShuffle === true;
    } else if (args.code) {
      const broadcast = await ctx.db
        .query("broadcasts")
        .withIndex("by_code", (q) => q.eq("code", args.code!))
        .first();
      playlist = broadcast?.fallbackPlaylist;
      enabled = broadcast?.fallbackEnabled === true;
      shuffle = broadcast?.fallbackShuffle === true;
    }

    return {
      tracks: [...(playlist ?? [])]
        .sort((a, b) => a.order - b.order)
        .map((track) => ({
          id: track.storageId as string,
          name: track.name,
          streamUrl: `/api/fallback-stream/${track.storageId}`,
        })),
      enabled,
      shuffle,
    };
  },
});

/**
 * Server-side helper for /api/fallback-stream/[storageId]: resolve the upstream
 * storage URL and file metadata for a track that belongs to a station playlist,
 * broadcast playlist, or pre-uploaded premiere.
 */
export const getFallbackStreamSource = query({
  args: { storageId: v.id("_storage") },
  handler: async (ctx, args) => {
    const stations = await ctx.db.query("stations").collect();
    const broadcasts = await ctx.db.query("broadcasts").collect();
    const allowed =
      stations.some((s) =>
        s.fallbackPlaylist?.some((track) => track.storageId === args.storageId),
      ) ||
      broadcasts.some(
        (b) =>
          b.premiereStorageId === args.storageId ||
          b.fallbackPlaylist?.some((track) => track.storageId === args.storageId),
      );
    if (!allowed) return null;

    const metadata = await ctx.db.system.get("_storage", args.storageId);
    const url = await ctx.storage.getUrl(args.storageId);
    if (!url || !metadata) return null;

    return {
      url,
      contentType: metadata.contentType ?? "audio/mpeg",
      size: metadata.size,
    };
  },
});

/**
 * Resolve a broadcast's thumbnail to a playable URL:
 * Convex storage IDs become signed/free storage URLs; pasted external URLs pass through.
 */
export const getThumbnailUrl = query({
  args: { code: v.string() },
  handler: async (ctx, args) => {
    const broadcast = await ctx.db
      .query("broadcasts")
      .withIndex("by_code", (q) => q.eq("code", args.code))
      .first();

    const thumbnail = broadcast?.thumbnailUrl;
    if (!thumbnail) return null;

    if (!STORAGE_ID_PATTERN.test(thumbnail)) return thumbnail;

    return (
      (await ctx.storage.getUrl(thumbnail as Id<"_storage">)) ?? thumbnail
    );
  },
});
