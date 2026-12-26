import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { mutation, query } from "./_generated/server";

// Convex storage IDs are opaque base64url-like strings without URL punctuation.
const STORAGE_ID_PATTERN = /^[A-Za-z0-9_-]{20,}$/;

/** Step 1 of uploading a thumbnail: get a short-lived upload URL from Convex storage. */
export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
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
    const broadcast = await ctx.db
      .query("broadcasts")
      .withIndex("by_code", (q) => q.eq("code", args.code))
      .first();

    if (!broadcast) {
      throw new ConvexError(`Broadcast ${args.code} not found`);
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
    const broadcast = await ctx.db.get(args.broadcastId);
    if (!broadcast) {
      throw new ConvexError(`Broadcast ${args.broadcastId} not found`);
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
