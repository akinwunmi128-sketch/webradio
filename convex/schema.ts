import { authTables } from "@convex-dev/auth/server";
import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const BROADCAST_STATUSES = ["scheduled", "live", "ended", "expired"] as const;
export const AUDIO_QUALITIES = ["low", "standard", "high"] as const;
export const VISIBILITIES = ["public", "private"] as const;
export const PLAYBACK_SPEEDS = [0.75, 1, 1.25, 1.5, 2] as const;

export const REPLAY_WINDOW_MS = 21 * 24 * 60 * 60 * 1000; // 3 weeks

export default defineSchema({
  ...authTables,
  broadcasts: defineTable({
    ownerId: v.optional(v.id("users")),
    code: v.string(), // 7-digit numeric code, e.g. "3486373"
    title: v.string(),
    description: v.string(),
    scheduledFor: v.number(),
    status: v.union(
      v.literal("scheduled"),
      v.literal("live"),
      v.literal("ended"),
      v.literal("expired"),
    ),
    quality: v.union(v.literal("low"), v.literal("standard"), v.literal("high")),
    thumbnailUrl: v.optional(v.string()), // Convex storage ID or external image URL
    liveVisibility: v.union(v.literal("public"), v.literal("private")),
    postStreamVisibility: v.union(v.literal("public"), v.literal("private")),
    eqLow: v.optional(v.number()), // -12..+12 dB
    eqMid: v.optional(v.number()),
    eqHigh: v.optional(v.number()),
    playbackSpeed: v.optional(v.number()), // 0.75, 1, 1.25, 1.5, 2
    fallbackUrl: v.string(),
    fallbackPlaylist: v.optional(
      v.array(
        v.object({
          storageId: v.id("_storage"),
          name: v.string(),
          order: v.number(),
        }),
      ),
    ),
    fallbackEnabled: v.optional(v.boolean()),
    fallbackShuffle: v.optional(v.boolean()),
    recordingUrl: v.optional(v.string()),
    recordingStorageId: v.optional(v.id("_storage")), // deleted by the 21-day expiry cron
    startedAt: v.optional(v.number()),
    endedAt: v.optional(v.number()),
    expiresAt: v.optional(v.number()), // endedAt + 21 days
    createdAt: v.number(),
  })
    .index("by_code", ["code"])
    .index("by_ownerId", ["ownerId"])
    .index("by_status_expiresAt", ["status", "expiresAt"]),

  analytics: defineTable({
    broadcastId: v.id("broadcasts"),
    peakListeners: v.number(),
    totalUniqueListeners: v.number(),
    messageCount: v.number(),
    likeCount: v.number(),
    shareCount: v.number(),
    replayCount: v.number(),
    downloadCount: v.number(),
  }).index("by_broadcastId", ["broadcastId"]),

  presence: defineTable({
    broadcastId: v.id("broadcasts"),
    listenerId: v.string(),
    lastSeen: v.number(),
  })
    .index("by_broadcastId", ["broadcastId"])
    .index("by_broadcastId_listenerId", ["broadcastId", "listenerId"]),

  messages: defineTable({
    broadcastId: v.id("broadcasts"),
    senderName: v.string(),
    text: v.string(),
    createdAt: v.number(),
    offsetMs: v.optional(v.number()), // ms elapsed since broadcast.startedAt
  })
    .index("by_broadcastId", ["broadcastId"])
    .index("by_broadcastId_createdAt", ["broadcastId", "createdAt"]),

  comments: defineTable({
    broadcastId: v.id("broadcasts"),
    authorName: v.string(),
    text: v.string(),
    isBroadcaster: v.optional(v.boolean()),
    createdAt: v.number(),
  })
    .index("by_broadcastId", ["broadcastId"])
    .index("by_broadcastId_createdAt", ["broadcastId", "createdAt"]),
});
