import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError, v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import type { Id } from "./_generated/dataModel";
import { mutation, query, type QueryCtx } from "./_generated/server";

const SLUG_MIN = 3;
const SLUG_MAX = 32;
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const STORAGE_ID_PATTERN = /^.{32}$/;

// 7-digit codes and framework routes are reserved so /[slug] never clashes.
const RESERVED_SLUGS = new Set([
  "admin",
  "api",
  "station",
  "stations",
  "login",
  "signin",
  "signout",
  "broadcast",
  "listen",
  "sitemap",
  "robots",
  "favicon",
  "_next",
]);

export function validateSlug(raw: string): string {
  const slug = raw.trim().toLowerCase();
  if (slug.length < SLUG_MIN || slug.length > SLUG_MAX) {
    throw new ConvexError("Link must be 3–32 characters");
  }
  if (!SLUG_PATTERN.test(slug)) {
    throw new ConvexError("Use lowercase letters, numbers, and single hyphens only");
  }
  if (/^\d{7}$/.test(slug)) {
    throw new ConvexError("7-digit codes are reserved for private sessions");
  }
  if (RESERVED_SLUGS.has(slug)) {
    throw new ConvexError("That link name is reserved");
  }
  return slug;
}

export function isPublicBroadcast(broadcast: Doc<"broadcasts">): boolean {
  return (
    broadcast.isPrivate !== true &&
    broadcast.liveVisibility !== "private" &&
    broadcast.postStreamVisibility !== "private"
  );
}

async function getStationBySlug(ctx: QueryCtx, slug: string) {
  return await ctx.db
    .query("stations")
    .withIndex("by_slug", (q) => q.eq("slug", slug))
    .first();
}

/** The signed-in broadcaster's permanent station, if claimed. */
export const getMyStation = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;
    return await ctx.db
      .query("stations")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .first();
  },
});

/** Real-time slug availability check for the Studio claim form. */
export const checkSlugAvailability = query({
  args: { slug: v.string() },
  handler: async (ctx, args) => {
    const slug = args.slug.trim().toLowerCase();
    if (slug.length < SLUG_MIN || slug.length > SLUG_MAX) {
      return { available: false, reason: `Use ${SLUG_MIN}–${SLUG_MAX} characters` };
    }
    if (!SLUG_PATTERN.test(slug)) {
      return {
        available: false,
        reason: "Use lowercase letters, numbers, and single hyphens only",
      };
    }
    if (/^\d{7}$/.test(slug)) {
      return { available: false, reason: "7-digit codes are reserved for private sessions" };
    }
    if (RESERVED_SLUGS.has(slug)) {
      return { available: false, reason: "That link name is reserved" };
    }
    const userId = await getAuthUserId(ctx);
    const existing = await getStationBySlug(ctx, slug);
    if (!existing || (userId && existing.userId === userId)) {
      return { available: true, reason: null };
    }
    return { available: false, reason: "This link is already taken" };
  },
});

/** Claim a permanent station link on first sign-in, or update its slug/profile later. */
export const claimStation = mutation({
  args: {
    slug: v.string(),
    displayName: v.optional(v.string()),
    bio: v.optional(v.string()),
    about: v.optional(v.string()),
    recurringServices: v.optional(v.array(v.object({ title: v.string(), dayOfWeek: v.number(), time: v.string(), description: v.string(), defaultMode: v.union(v.literal("live"), v.literal("premiere")) }))),
    spotifyUrl: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new ConvexError("Authentication required");

    const slug = validateSlug(args.slug);
    const existing = await getStationBySlug(ctx, slug);
    const mine = await ctx.db
      .query("stations")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .first();

    if (existing && existing.userId !== userId) {
      throw new ConvexError("This link is already taken");
    }

    const viewer = await ctx.db.get(userId);
    const displayName =
      args.displayName?.trim() ||
      mine?.displayName ||
      viewer?.name ||
      viewer?.email?.split("@")[0] ||
      "My Station";
    const bio = args.bio?.trim() || undefined;
    const now = Date.now();

    if (mine) {
      await ctx.db.patch(mine._id, { slug, displayName, bio, about: args.about?.trim() || undefined, recurringServices: args.recurringServices ?? mine.recurringServices, ...(args.spotifyUrl !== undefined ? { spotifyUrl: args.spotifyUrl.trim() || undefined } : {}), updatedAt: now });
      // Keep all of this broadcaster's broadcasts linked to the station.
      const owned = await ctx.db
        .query("broadcasts")
        .withIndex("by_ownerId", (q) => q.eq("ownerId", userId))
        .collect();
      for (const broadcast of owned) {
        if (broadcast.stationId !== mine._id) {
          await ctx.db.patch(broadcast._id, { stationId: mine._id });
        }
      }
      return mine._id;
    }

    const stationId = await ctx.db.insert("stations", {
      userId,
      slug,
      displayName,
      bio,
      about: args.about?.trim() || undefined,
      recurringServices: args.recurringServices ?? [],
      ...(args.spotifyUrl !== undefined ? { spotifyUrl: args.spotifyUrl.trim() || undefined } : {}),
      createdAt: now,
      updatedAt: now,
    });

    const owned = await ctx.db
      .query("broadcasts")
      .withIndex("by_ownerId", (q) => q.eq("ownerId", userId))
      .collect();
    for (const broadcast of owned) {
      await ctx.db.patch(broadcast._id, { stationId });
    }

    return stationId;
  },
});

/** Update station display name / bio without changing the permanent slug. */
export const updateProfile = mutation({
  args: {
    displayName: v.optional(v.string()),
    bio: v.optional(v.string()),
    about: v.optional(v.string()),
    recurringServices: v.optional(v.array(v.object({ title: v.string(), dayOfWeek: v.number(), time: v.string(), description: v.string(), defaultMode: v.union(v.literal("live"), v.literal("premiere")) }))),
    spotifyUrl: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new ConvexError("Authentication required");
    const station = await ctx.db
      .query("stations")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .first();
    if (!station) throw new ConvexError("Claim your station link first");

    await ctx.db.patch(station._id, {
      displayName: args.displayName?.trim() || station.displayName,
      bio: args.bio?.trim() || undefined,
      about: args.about?.trim() || undefined,
      recurringServices: args.recurringServices ?? station.recurringServices,
      spotifyUrl: args.spotifyUrl !== undefined ? args.spotifyUrl.trim() || undefined : station.spotifyUrl,
      updatedAt: Date.now(),
    });
    return station._id;
  },
});

/** Save the broadcaster's station-wide listener announcement. */
export const updateAnnouncement = mutation({
  args: {
    message: v.string(),
    durationMode: v.union(v.literal("permanent"), v.literal("temporary")),
    durationMs: v.number(),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new ConvexError("Authentication required");
    const station = await ctx.db.query("stations").withIndex("by_userId", q => q.eq("userId", userId)).first();
    if (!station) throw new ConvexError("Claim your station link first");
    await ctx.db.patch(station._id, {
      announcement: args.message.trim() || undefined,
      announcementDurationMode: args.durationMode,
      announcementDurationMs: Math.min(86_400_000, Math.max(5_000, args.durationMs)),
      updatedAt: Date.now(),
    });
    return station._id;
  },
});

/**
 * Public listener view for /[slug]: live-first active broadcast (or active
 * scheduled premiere), plus the broadcaster's off-air playlist. Never exposes
 * a list of upcoming scheduled streams or any private session.
 */
export const getStationPage = query({
  args: { slug: v.string() },
  handler: async (ctx, args) => {
    const station = await getStationBySlug(ctx, args.slug);
    if (!station) return null;

    let all = await ctx.db
      .query("broadcasts")
      .withIndex("by_stationId", (q) => q.eq("stationId", station._id))
      .collect();
    if (all.length === 0) {
      all = await ctx.db
        .query("broadcasts")
        .withIndex("by_ownerId", (q) => q.eq("ownerId", station.userId))
        .collect();
    }

    const publicBroadcasts = all.filter(isPublicBroadcast);
    const now = Date.now();

    // Priority: real-time live broadcast, then active premiere (including a
    // scheduled premiere whose start time has arrived but cron hasn't run yet).
    const active =
      publicBroadcasts.find((b) => b.status === "live") ??
      publicBroadcasts.find(
        (b) =>
          b.status === "scheduled" &&
          b.broadcastMode === "premiere" &&
          b.scheduledFor <= now,
      ) ??
      null;

    // Only a single upcoming premiere marker for the badge countdown — no list.
    const upcomingPremiere =
      publicBroadcasts.find(
        (b) =>
          b.status === "scheduled" &&
          b.broadcastMode === "premiere" &&
          b.scheduledFor > now,
      ) ?? null;
    const upcoming = publicBroadcasts
      .filter((b) => b.status === "scheduled" && b.scheduledFor > now)
      .sort((a, b) => a.scheduledFor - b.scheduledFor)
      .map((b) => ({
        title: b.title,
        description: b.description,
        thumbnailUrl: b.thumbnailUrl ?? null,
        code: b.code,
        scheduledFor: b.scheduledFor,
        mode: b.broadcastMode ?? "live",
        isPremiere: b.broadcastMode === "premiere",
      }));

    const tracks = [...(station.fallbackPlaylist ?? [])]
      .sort((a, b) => a.order - b.order)
      .map((track) => ({
        id: track.storageId as string,
        name: track.name,
        streamUrl: `/api/fallback-stream/${track.storageId}`,
      }));

    return {
      serverNow: now,
      station: {
        slug: station.slug,
        displayName: station.displayName,
        bio: station.bio ?? null,
        about: station.about ?? null,
        recurringServices: station.recurringServices ?? [],
        spotifyUrl: station.spotifyUrl ?? null,
        announcement: station.announcement ?? null,
        announcementDurationMode: station.announcementDurationMode ?? "permanent",
        announcementDurationMs: station.announcementDurationMs ?? 30_000,
      },
      broadcast: active
        ? await (async () => {
            const { premiereStorageId, recordingUrl, recordingStorageId, ...safe } =
              active;
            const allowDownload = active.allowDownload === true;
            const premiereDownloadUrl =
              allowDownload && premiereStorageId
                ? await ctx.storage.getUrl(premiereStorageId)
                : null;
            return {
              ...safe,
              announcement: active.announcement || station.announcement || null,
              announcementDurationMode: active.announcement
                ? (active.announcementDurationMode ?? "permanent")
                : (station.announcementDurationMode ?? "permanent"),
              announcementDurationMs: active.announcement
                ? (active.announcementDurationMs ?? 30_000)
                : (station.announcementDurationMs ?? 30_000),
              announcementScope: active.announcement ? "event" as const : "station" as const,
              startedAt:
                active.startedAt ??
                (active.status === "scheduled" ? active.scheduledFor : undefined),
              status:
                active.status === "scheduled" ? ("live" as const) : active.status,
              premiereStreamUrl: premiereStorageId
                ? `/api/fallback-stream/${premiereStorageId}`
                : null,
              premiereDownloadUrl,
              hasRecording: Boolean(recordingUrl || recordingStorageId),
              thumbnailResolvedUrl: active.thumbnailUrl
                ? STORAGE_ID_PATTERN.test(active.thumbnailUrl)
                  ? await ctx.storage.getUrl(active.thumbnailUrl as Id<"_storage">)
                  : active.thumbnailUrl
                : null,
            };
          })()
        : null,
      upcomingPremiere: upcomingPremiere
        ? {
            title: upcomingPremiere.title,
            scheduledFor: upcomingPremiere.scheduledFor,
          }
        : null,
      upcoming,
      playlist: {
        tracks,
        enabled: station.fallbackEnabled === true,
        shuffle: station.fallbackShuffle === true,
      },
    };
  },
});

/** Public list of claimed stations for the home page (no upcoming streams listed). */
export const listPublicStations = query({
  args: {},
  handler: async (ctx) => {
    const stations = await ctx.db.query("stations").collect();
    const broadcastCount = await ctx.db.query("broadcasts").collect();
    const activeByOwner = new Set(
      broadcastCount
        .filter((b) => b.status === "live" && isPublicBroadcast(b))
        .map((b) => b.ownerId),
    );
    return stations
      .sort((a, b) => {
        const aLive = activeByOwner.has(a.userId) ? 1 : 0;
        const bLive = activeByOwner.has(b.userId) ? 1 : 0;
        return bLive - aLive || a.displayName.localeCompare(b.displayName);
      })
      .slice(0, 24)
      .map((s) => ({
        slug: s.slug,
        displayName: s.displayName,
        bio: s.bio ?? null,
        isLive: activeByOwner.has(s.userId),
      }));
  },
});
