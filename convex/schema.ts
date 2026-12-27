import { authTables } from "@convex-dev/auth/server";
import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const BROADCAST_STATUSES = [
  "scheduled",
  "queued",
  "live",
  "ended",
  "expired",
] as const;
export const AUDIO_QUALITIES = ["low", "standard", "high"] as const;
export const VISIBILITIES = ["public", "private"] as const;
export const PLAYBACK_SPEEDS = [0.75, 1, 1.25, 1.5, 2] as const;
export const BROADCAST_MODES = ["live", "premiere"] as const;

export const REPLAY_WINDOW_MS = 21 * 24 * 60 * 60 * 1000; // 3 weeks

const fallbackTrack = v.object({
  storageId: v.id("_storage"),
  name: v.string(),
  order: v.number(),
  durationMs: v.optional(v.number()),
});

export default defineSchema({
  ...authTables,

  /** Permanent, customizable public station link owned by a signed-in broadcaster. */
  stations: defineTable({
    userId: v.id("users"),
    slug: v.string(), // unique URL-safe slug, e.g. "daniels-radio"
    displayName: v.string(),
    bio: v.optional(v.string()),
    about: v.optional(v.string()),
    recurringServices: v.optional(v.array(v.object({
      title: v.string(),
      dayOfWeek: v.number(),
      time: v.string(),
      description: v.string(),
      defaultMode: v.union(v.literal("live"), v.literal("premiere")),
    }))),
    announcement: v.optional(v.string()),
    announcementDurationMode: v.optional(v.union(v.literal("permanent"), v.literal("temporary"))),
    announcementDurationMs: v.optional(v.number()),
    fallbackPlaylist: v.optional(v.array(fallbackTrack)),
    fallbackEnabled: v.optional(v.boolean()),
    fallbackShuffle: v.optional(v.boolean()),
    offAirFallbackPlaylistId: v.optional(v.id("playlists")),
    offAirFallbackStorageId: v.optional(v.id("_storage")),
    spotifyUrl: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_userId", ["userId"])
    .index("by_slug", ["slug"]),

  broadcasts: defineTable({
    ownerId: v.optional(v.id("users")),
    stationId: v.optional(v.id("stations")),
    code: v.string(), // 7-digit numeric code, e.g. "3486373"
    liveRoomName: v.optional(v.string()), // Stable LiveKit room when a public code is edited.
    title: v.string(),
    description: v.string(),
    scheduledFor: v.number(),
    autoStart: v.optional(v.boolean()),
    status: v.union(
      v.literal("scheduled"),
      v.literal("queued"),
      v.literal("live"),
      v.literal("ended"),
      v.literal("expired"),
    ),
    broadcastMode: v.optional(v.union(v.literal("live"), v.literal("premiere"))),
    isPrivate: v.optional(v.boolean()), // private sessions are only reachable via /[code]
    allowDownload: v.optional(v.boolean()), // default false — protects audio from downloads
    premiereStorageId: v.optional(v.id("_storage")), // pre-uploaded premiere audio
    premiereDurationMs: v.optional(v.number()),
    quality: v.union(v.literal("low"), v.literal("standard"), v.literal("high")),
    thumbnailUrl: v.optional(v.string()), // Convex storage ID or external image URL
    spotifyUrl: v.optional(v.string()),
    loop: v.optional(v.boolean()),
    announcement: v.optional(v.string()),
    announcementScope: v.optional(v.union(v.literal("event"), v.literal("station"))),
    announcementDurationMode: v.optional(v.union(v.literal("permanent"), v.literal("temporary"))),
    announcementDurationMs: v.optional(v.number()),
    liveVisibility: v.union(v.literal("public"), v.literal("private")),
    postStreamVisibility: v.union(v.literal("public"), v.literal("private")),
    eqLow: v.optional(v.number()), // -12..+12 dB
    eqMid: v.optional(v.number()),
    eqHigh: v.optional(v.number()),
    playbackSpeed: v.optional(v.number()), // 0.75, 1, 1.25, 1.5, 2
    fallbackUrl: v.string(),
    fallbackPlaylist: v.optional(v.array(fallbackTrack)),
    fallbackEnabled: v.optional(v.boolean()),
    fallbackShuffle: v.optional(v.boolean()),
    offAirFallbackPlaylistId: v.optional(v.id("playlists")),
    offAirFallbackStorageId: v.optional(v.id("_storage")),
    recordingUrl: v.optional(v.string()),
    recordingStorageId: v.optional(v.id("_storage")), // deleted by the 21-day expiry cron
    startedAt: v.optional(v.number()),
    endedAt: v.optional(v.number()),
    expiresAt: v.optional(v.number()), // endedAt + 21 days
    createdAt: v.number(),
  })
    .index("by_code", ["code"])
    .index("by_ownerId", ["ownerId"])
    .index("by_stationId", ["stationId"])
    .index("by_stationId_status", ["stationId", "status"])
    .index("by_status_expiresAt", ["status", "expiresAt"]),

  /** Uploaded sets of audio for server-clock-synced unattended playback. */
  playlists: defineTable({
    ownerId: v.id("users"),
    stationId: v.optional(v.id("stations")),
    name: v.string(),
    loop: v.boolean(),
    shuffle: v.boolean(),
    startedAt: v.optional(v.number()),
    scheduledFor: v.optional(v.number()),
    totalDurationMs: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_ownerId", ["ownerId"])
    .index("by_stationId", ["stationId"])
    .index("by_scheduledFor", ["scheduledFor"]),

  playlistTracks: defineTable({
    playlistId: v.id("playlists"),
    storageId: v.id("_storage"),
    name: v.string(),
    order: v.number(),
    durationMs: v.number(),
  })
    .index("by_playlistId_order", ["playlistId", "order"])
    .index("by_storageId", ["storageId"]),

  analytics: defineTable({
    broadcastId: v.id("broadcasts"),
    peakListeners: v.number(),
    totalUniqueListeners: v.number(),
    messageCount: v.number(),
    commentCount: v.optional(v.number()),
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
