import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { mutation, query } from "./_generated/server";
import { requireBroadcastOwner } from "./broadcasts";

// Convex storage IDs are opaque base64url-like strings without URL punctuation.
const STORAGE_ID_PATTERN = /^[A-Za-z0-9_-]{20,}$/;

/** Step 1 of uploading a thumbnail or replay: get a short-lived upload URL from Convex storage. */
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
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new ConvexError("Authentication required");
    }
    const broadcast = await ctx.db
      .query("broadcasts")
      .withIndex("by_code", (q) => q.eq("code", args.code))
      .first();

    if (!broadcast) {
      throw new ConvexError(`Broadcast ${args.code} not found`);
    }
    if (broadcast.ownerId !== userId) {
      throw new ConvexError("You do not have permission to update this broadcast");
    }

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

/** Append an uploaded audio track to the broadcaster's Off-Air Radio playlist. */
export const addFallbackTrack = mutation({
  args: {
    code: v.string(),
    storageId: v.id("_storage"),
    name: v.string(),
  },
  handler: async (ctx, args) => {
    const { broadcast } = await requireBroadcastOwner(ctx, args.code);
    const current = broadcast.fallbackPlaylist ?? [];
    const nextOrder =
      current.length === 0 ? 0 : Math.max(...current.map((t) => t.order)) + 1;

    await ctx.db.patch(broadcast._id, {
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
    code: v.string(),
    storageId: v.id("_storage"),
  },
  handler: async (ctx, args) => {
    const { broadcast } = await requireBroadcastOwner(ctx, args.code);
    const remaining = (broadcast.fallbackPlaylist ?? []).filter(
      (track) => track.storageId !== args.storageId,
    );

    try {
      await ctx.storage.delete(args.storageId);
    } catch {
      // Ignore missing file so the playlist entry is still removed.
    }

    await ctx.db.patch(broadcast._id, {
      fallbackPlaylist: remaining.map((track, index) => ({
        ...track,
        order: index,
      })),
      fallbackEnabled: remaining.length > 0 ? broadcast.fallbackEnabled : false,
    });
    return remaining.length;
  },
});

/** Reorder playlist tracks by their storage IDs (owner only). */
export const reorderFallbackPlaylist = mutation({
  args: {
    code: v.string(),
    orderedStorageIds: v.array(v.id("_storage")),
  },
  handler: async (ctx, args) => {
    const { broadcast } = await requireBroadcastOwner(ctx, args.code);
    const current = broadcast.fallbackPlaylist ?? [];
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
    await ctx.db.patch(broadcast._id, { fallbackPlaylist: reordered });
    return reordered.length;
  },
});

/** Public playlist data for listeners: only proxy URLs, never raw Convex storage URLs. */
export const getFallbackPlaylist = query({
  args: { code: v.string() },
  handler: async (ctx, args) => {
    const broadcast = await ctx.db
      .query("broadcasts")
      .withIndex("by_code", (q) => q.eq("code", args.code))
      .first();

    if (!broadcast) {
      return { tracks: [] as Array<{ id: string; name: string; streamUrl: string }>, enabled: false, shuffle: false };
    }

    const tracks = [...(broadcast.fallbackPlaylist ?? [])]
      .sort((a, b) => a.order - b.order)
      .map((track) => ({
        id: track.storageId as string,
        name: track.name,
        streamUrl: `/api/fallback-stream/${track.storageId}`,
      }));

    return {
      tracks,
      enabled: broadcast.fallbackEnabled === true,
      shuffle: broadcast.fallbackShuffle === true,
    };
  },
});

/**
 * Server-side helper for /api/fallback-stream/[storageId]: resolve the upstream
 * storage URL and file metadata for a track that belongs to a broadcast playlist.
 */
export const getFallbackStreamSource = query({
  args: { storageId: v.id("_storage") },
  handler: async (ctx, args) => {
    const broadcasts = await ctx.db.query("broadcasts").collect();
    const belongsToPlaylist = broadcasts.some((broadcast) =>
      broadcast.fallbackPlaylist?.some((track) => track.storageId === args.storageId),
    );
    if (!belongsToPlaylist) return null;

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
