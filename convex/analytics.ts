import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx } from "./_generated/server";

const ACTIVE_WINDOW_MS = 30_000;

type AnalyticsCounters = {
  peakListeners: number;
  totalUniqueListeners: number;
  messageCount: number;
  likeCount: number;
  shareCount: number;
  replayCount: number;
  downloadCount: number;
};

async function readAnalytics(
  ctx: Pick<MutationCtx, "db">,
  broadcastId: Id<"broadcasts">,
) {
  return await ctx.db
    .query("analytics")
    .withIndex("by_broadcastId", (q) => q.eq("broadcastId", broadcastId))
    .first();
}

async function updateAnalytics(
  ctx: MutationCtx,
  broadcastId: Id<"broadcasts">,
  update: (current: AnalyticsCounters) => AnalyticsCounters,
): Promise<AnalyticsCounters> {
  const existing = await readAnalytics(ctx, broadcastId);
  const current: AnalyticsCounters = {
    peakListeners: existing?.peakListeners ?? 0,
    totalUniqueListeners: existing?.totalUniqueListeners ?? 0,
    messageCount: existing?.messageCount ?? 0,
    likeCount: existing?.likeCount ?? 0,
    shareCount: existing?.shareCount ?? 0,
    replayCount: existing?.replayCount ?? 0,
    downloadCount: existing?.downloadCount ?? 0,
  };
  const next = update(current);

  if (existing) {
    await ctx.db.patch(existing._id, next);
  } else {
    await ctx.db.insert("analytics", { broadcastId, ...next });
  }
  return next;
}

/** Listener presence heartbeat (sent every ~15s while listening live). */
export const heartbeat = mutation({
  args: {
    broadcastId: v.id("broadcasts"),
    listenerId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const listenerId =
      args.listenerId ?? `listener-${now}-${Math.random().toString(36).slice(2)}`;

    const existingPresence = await ctx.db
      .query("presence")
      .withIndex("by_broadcastId_listenerId", (q) =>
        q.eq("broadcastId", args.broadcastId).eq("listenerId", listenerId),
      )
      .first();

    if (existingPresence) {
      await ctx.db.patch(existingPresence._id, { lastSeen: now });
    } else {
      await ctx.db.insert("presence", {
        broadcastId: args.broadcastId,
        listenerId,
        lastSeen: now,
      });
    }

    const activeListeners = await ctx.db
      .query("presence")
      .withIndex("by_broadcastId", (q) =>
        q.eq("broadcastId", args.broadcastId),
      )
      .filter((q) => q.gt(q.field("lastSeen"), now - ACTIVE_WINDOW_MS))
      .collect();

    const activeCount = activeListeners.length;

    await updateAnalytics(ctx, args.broadcastId, (current) => ({
      ...current,
      totalUniqueListeners:
        current.totalUniqueListeners + (existingPresence ? 0 : 1),
      peakListeners: Math.max(current.peakListeners, activeCount),
    }));

    return { activeListeners: activeCount, listenerId };
  },
});

/** Count listeners active within the last 30 seconds. */
export const activeListenerCount = query({
  args: { broadcastId: v.id("broadcasts") },
  handler: async (ctx, args) => {
    const cutoff = Date.now() - ACTIVE_WINDOW_MS;
    const active = await ctx.db
      .query("presence")
      .withIndex("by_broadcastId", (q) =>
        q.eq("broadcastId", args.broadcastId),
      )
      .filter((q) => q.gt(q.field("lastSeen"), cutoff))
      .collect();
    return active.length;
  },
});

/** Full analytics (plus current active listener count) for a broadcast. */
export const getByBroadcast = query({
  args: { broadcastId: v.id("broadcasts") },
  handler: async (ctx, args) => {
    const analytics = await ctx.db
      .query("analytics")
      .withIndex("by_broadcastId", (q) =>
        q.eq("broadcastId", args.broadcastId),
      )
      .first();

    const cutoff = Date.now() - ACTIVE_WINDOW_MS;
    const active = await ctx.db
      .query("presence")
      .withIndex("by_broadcastId", (q) =>
        q.eq("broadcastId", args.broadcastId),
      )
      .filter((q) => q.gt(q.field("lastSeen"), cutoff))
      .collect();

    return {
      activeListeners: active.length,
      peakListeners: analytics?.peakListeners ?? 0,
      totalUniqueListeners: analytics?.totalUniqueListeners ?? 0,
      messageCount: analytics?.messageCount ?? 0,
      commentCount: analytics?.commentCount ?? 0,
      likeCount: analytics?.likeCount ?? 0,
      shareCount: analytics?.shareCount ?? 0,
      replayCount: analytics?.replayCount ?? 0,
      downloadCount: analytics?.downloadCount ?? 0,
    };
  },
});

/** Record a listener like. */
export const incrementLikeCount = mutation({
  args: { broadcastId: v.id("broadcasts") },
  handler: async (ctx, args) => {
    return await updateAnalytics(ctx, args.broadcastId, (current) => ({
      ...current,
      likeCount: current.likeCount + 1,
    }));
  },
});

/** Record a broadcast link share. */
export const incrementShareCount = mutation({
  args: { broadcastId: v.id("broadcasts") },
  handler: async (ctx, args) => {
    return await updateAnalytics(ctx, args.broadcastId, (current) => ({
      ...current,
      shareCount: current.shareCount + 1,
    }));
  },
});

/** Record a replay play during the 3-week window. */
export const incrementReplayCount = mutation({
  args: { broadcastId: v.id("broadcasts") },
  handler: async (ctx, args) => {
    return await updateAnalytics(ctx, args.broadcastId, (current) => ({
      ...current,
      replayCount: current.replayCount + 1,
    }));
  },
});

/** Record a replay audio download during the 3-week window. */
export const incrementDownloadCount = mutation({
  args: { broadcastId: v.id("broadcasts") },
  handler: async (ctx, args) => {
    return await updateAnalytics(ctx, args.broadcastId, (current) => ({
      ...current,
      downloadCount: current.downloadCount + 1,
    }));
  },
});
