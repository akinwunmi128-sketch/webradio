import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { requireBroadcastOwner } from "./broadcasts";
import { internal } from "./_generated/api";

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
    tracks: Array<{ id: string; name: string; streamUrl: string; durationMs?: number }>;
    enabled: boolean;
    shuffle: boolean;
    loop?: boolean;
    startedAt?: number | null;
    totalDurationMs?: number;
    fallbackPlaylistId?: Id<"playlists">;
    fallbackStorageId?: Id<"_storage">;
    serverNow: number;
  }> => {
    let playlist: Doc<"stations">["fallbackPlaylist"] | undefined;
    let enabled = false;
    let shuffle = false;
    let playlistId: Id<"playlists"> | undefined;
    let storageId: Id<"_storage"> | undefined;

    if (args.slug) {
      const station = await ctx.db
        .query("stations")
        .withIndex("by_slug", (q) => q.eq("slug", args.slug!))
        .first();
      playlist = station?.fallbackPlaylist;
      enabled = station?.fallbackEnabled === true;
      shuffle = station?.fallbackShuffle === true;
      playlistId = station?.offAirFallbackPlaylistId;
      storageId = station?.offAirFallbackStorageId;
    } else if (args.code) {
      const broadcast = await ctx.db
        .query("broadcasts")
        .withIndex("by_code", (q) => q.eq("code", args.code!))
        .first();
      const station = broadcast?.stationId ? await ctx.db.get(broadcast.stationId) : null;
      playlist = station?.fallbackPlaylist ?? broadcast?.fallbackPlaylist;
      enabled = (station?.fallbackEnabled ?? broadcast?.fallbackEnabled) === true;
      shuffle = (station?.fallbackShuffle ?? broadcast?.fallbackShuffle) === true;
      playlistId = station?.offAirFallbackPlaylistId ?? broadcast?.offAirFallbackPlaylistId;
      storageId = station?.offAirFallbackStorageId ?? broadcast?.offAirFallbackStorageId;
    }

    if (playlistId) {
      const saved = await ctx.db.get(playlistId);
      let savedTracks = await ctx.db.query("playlistTracks").withIndex("by_playlistId_order", q => q.eq("playlistId", playlistId!)).collect();
      if (storageId) savedTracks = savedTracks.filter(track => track.storageId === storageId);
      if (!storageId && saved?.shuffle) savedTracks.sort((a, b) => stablePlaylistKey(`${playlistId}:${a.storageId}`) - stablePlaylistKey(`${playlistId}:${b.storageId}`));
      return {
        tracks: savedTracks.map(track => ({ id: track.storageId as string, name: track.name, durationMs: track.durationMs, streamUrl: `/api/fallback-stream/${track.storageId}` })),
        enabled: enabled && (!saved?.scheduledFor || !!saved.startedAt),
        shuffle: storageId ? false : (saved?.shuffle ?? shuffle),
        loop: storageId ? true : (saved?.loop ?? true),
        startedAt: saved?.startedAt ?? null,
        totalDurationMs: storageId ? (savedTracks[0]?.durationMs ?? 0) : (saved?.totalDurationMs ?? 0),
        fallbackPlaylistId: playlistId,
        fallbackStorageId: storageId,
        serverNow: Date.now(),
      };
    }

    return {
      tracks: [...(playlist ?? [])]
        .sort((a, b) => a.order - b.order)
        .map((track) => ({
          id: track.storageId as string,
          name: track.name,
          durationMs: track.durationMs,
          streamUrl: `/api/fallback-stream/${track.storageId}`,
        })),
      enabled,
      shuffle,
      loop: true,
      serverNow: Date.now(),
    };
  },
});

async function requireOwnedPlaylist(ctx: MutationCtx, playlistId: Id<"playlists">) {
  const userId = await getAuthUserId(ctx);
  if (!userId) throw new ConvexError("Authentication required");
  const playlist = await ctx.db.get(playlistId);
  if (!playlist || playlist.ownerId !== userId) throw new ConvexError("Playlist not found or not owned by you");
  return playlist;
}

function stablePlaylistKey(value: string) {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
  return hash >>> 0;
}

/** Create a named audio folder owned by the broadcaster. */
export const createPlaylist = mutation({
  args: { code: v.string(), name: v.string() },
  handler: async (ctx, args) => {
    const { userId, broadcast } = await requireBroadcastOwner(ctx, args.code);
    const name = args.name.trim().slice(0, 80);
    if (!name) throw new ConvexError("Enter a playlist name");
    const now = Date.now();
    return await ctx.db.insert("playlists", {
      ownerId: userId,
      stationId: broadcast.stationId,
      name,
      loop: true,
      shuffle: false,
      totalDurationMs: 0,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const listPlaylists = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return [];
    const rows = await ctx.db.query("playlists").withIndex("by_ownerId", q => q.eq("ownerId", userId)).order("desc").take(50);
    return await Promise.all(rows.map(async playlist => ({
      ...playlist,
      tracks: (await ctx.db.query("playlistTracks").withIndex("by_playlistId_order", q => q.eq("playlistId", playlist._id)).collect()).map(track => ({
        id: track.storageId as string,
        name: track.name,
        order: track.order,
        durationMs: track.durationMs,
        streamUrl: `/api/fallback-stream/${track.storageId}`,
      })),
    })));
  },
});

export const addPlaylistTrack = mutation({
  args: { playlistId: v.id("playlists"), storageId: v.id("_storage"), name: v.string(), durationMs: v.number() },
  handler: async (ctx, args) => {
    const playlist = await requireOwnedPlaylist(ctx, args.playlistId);
    const tracks = await ctx.db.query("playlistTracks").withIndex("by_playlistId_order", q => q.eq("playlistId", playlist._id)).collect();
    const durationMs = Math.max(1, Math.round(args.durationMs));
    await ctx.db.insert("playlistTracks", {
      playlistId: playlist._id,
      storageId: args.storageId,
      name: args.name.trim() || "Untitled audio",
      order: tracks.length,
      durationMs,
    });
    await ctx.db.patch(playlist._id, { totalDurationMs: playlist.totalDurationMs + durationMs, updatedAt: Date.now() });
    return tracks.length + 1;
  },
});

export const updatePlaylistPlayback = mutation({
  args: { playlistId: v.id("playlists"), loop: v.optional(v.boolean()), shuffle: v.optional(v.boolean()), start: v.optional(v.boolean()), scheduledFor: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const playlist = await requireOwnedPlaylist(ctx, args.playlistId);
    const tracks = await ctx.db.query("playlistTracks").withIndex("by_playlistId_order", q => q.eq("playlistId", playlist._id)).take(1);
    if ((args.start || args.scheduledFor !== undefined) && tracks.length === 0) throw new ConvexError("Upload audio before starting a playlist");
    const now = Date.now();
    if (args.scheduledFor !== undefined) {
      await ctx.db.patch(playlist._id, { loop: args.loop ?? playlist.loop, shuffle: args.shuffle ?? playlist.shuffle, scheduledFor: args.scheduledFor, startedAt: undefined, updatedAt: now });
      await ctx.scheduler.runAt(Math.max(now, args.scheduledFor), internal.storage.startScheduledPlaylist, { playlistId: playlist._id, scheduledFor: args.scheduledFor });
    } else {
      await ctx.db.patch(playlist._id, { loop: args.loop ?? playlist.loop, shuffle: args.shuffle ?? playlist.shuffle, startedAt: args.start ? now : playlist.startedAt, scheduledFor: args.start ? undefined : playlist.scheduledFor, updatedAt: now });
    }
    return playlist._id;
  },
});

export const startScheduledPlaylist = internalMutation({
  args: { playlistId: v.id("playlists"), scheduledFor: v.number() },
  handler: async (ctx, args) => {
    const playlist = await ctx.db.get(args.playlistId);
    if (!playlist || playlist.scheduledFor !== args.scheduledFor) return false;
    await ctx.db.patch(playlist._id, { startedAt: args.scheduledFor, scheduledFor: undefined, updatedAt: Date.now() });
    return true;
  },
});

export const setOffAirFallback = mutation({
  args: { code: v.string(), playlistId: v.optional(v.id("playlists")), storageId: v.optional(v.id("_storage")) },
  handler: async (ctx, args) => {
    const { broadcast, userId } = await requireBroadcastOwner(ctx, args.code);
    let selectedPlaylistId = args.playlistId;
    if (args.playlistId) {
      const playlist = await requireOwnedPlaylist(ctx, args.playlistId);
      if (playlist.ownerId !== userId) throw new ConvexError("Playlist is not yours");
      if ((await ctx.db.query("playlistTracks").withIndex("by_playlistId_order", q => q.eq("playlistId", args.playlistId!)).take(1)).length === 0) {
        throw new ConvexError("Upload audio before choosing this playlist as a fallback");
      }
    }
    if (args.storageId) {
      const track = await ctx.db.query("playlistTracks").withIndex("by_storageId", q => q.eq("storageId", args.storageId!)).first();
      const ownerPlaylist = track ? await ctx.db.get(track.playlistId) : null;
      if (!track || ownerPlaylist?.ownerId !== userId) throw new ConvexError("Uploaded audio not found");
      selectedPlaylistId = track.playlistId;
    }
    if (selectedPlaylistId) {
      const saved = await ctx.db.get(selectedPlaylistId);
      if (saved && !saved.startedAt && !saved.scheduledFor) {
        await ctx.db.patch(saved._id, { startedAt: Date.now(), updatedAt: Date.now() });
      }
    }
    const station = broadcast.stationId ? await ctx.db.get(broadcast.stationId) : null;
    if (station) {
      await ctx.db.patch(station._id, { offAirFallbackPlaylistId: selectedPlaylistId, offAirFallbackStorageId: args.storageId, fallbackEnabled: Boolean(selectedPlaylistId || args.storageId), updatedAt: Date.now() });
    } else {
      await ctx.db.patch(broadcast._id, { offAirFallbackPlaylistId: selectedPlaylistId, offAirFallbackStorageId: args.storageId, fallbackEnabled: Boolean(selectedPlaylistId || args.storageId) });
    }
    return selectedPlaylistId ?? args.storageId ?? null;
  },
});

/** Public playback data for a selected uploaded playlist. */
export const getPlaylistPlayback = query({
  args: { playlistId: v.id("playlists"), storageId: v.optional(v.id("_storage")) },
  handler: async (ctx, args) => {
    const playlist = await ctx.db.get(args.playlistId);
    if (!playlist) return null;
    let tracks = await ctx.db.query("playlistTracks").withIndex("by_playlistId_order", q => q.eq("playlistId", playlist._id)).collect();
    if (args.storageId) tracks = tracks.filter(track => track.storageId === args.storageId);
    return {
      name: playlist.name,
      startedAt: playlist.startedAt ?? null,
      scheduledFor: playlist.scheduledFor ?? null,
      totalDurationMs: args.storageId ? (tracks[0]?.durationMs ?? 0) : playlist.totalDurationMs,
      loop: args.storageId ? true : playlist.loop,
      shuffle: args.storageId ? false : playlist.shuffle,
      tracks: tracks.map(track => ({ id: track.storageId as string, name: track.name, durationMs: track.durationMs, streamUrl: `/api/fallback-stream/${track.storageId}` })),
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
    const playlistTrack = await ctx.db.query("playlistTracks").withIndex("by_storageId", q => q.eq("storageId", args.storageId)).first();
    const playlistSelected = playlistTrack && (
      stations.some(station => station.offAirFallbackPlaylistId === playlistTrack.playlistId && (!station.offAirFallbackStorageId || station.offAirFallbackStorageId === args.storageId)) ||
      broadcasts.some(broadcast => broadcast.offAirFallbackPlaylistId === playlistTrack.playlistId && (!broadcast.offAirFallbackStorageId || broadcast.offAirFallbackStorageId === args.storageId))
    );
    const allowed =
      Boolean(playlistSelected) ||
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
