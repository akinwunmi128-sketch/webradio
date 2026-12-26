import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx } from "./_generated/server";

async function incrementMessageCount(ctx: MutationCtx, broadcastId: Id<"broadcasts">) {
  const analytics = await ctx.db
    .query("analytics")
    .withIndex("by_broadcastId", (q) => q.eq("broadcastId", broadcastId))
    .first();

  if (analytics) {
    await ctx.db.patch(analytics._id, {
      messageCount: analytics.messageCount + 1,
    });
  } else {
    await ctx.db.insert("analytics", {
      broadcastId,
      peakListeners: 0,
      totalUniqueListeners: 0,
      messageCount: 1,
      likeCount: 0,
      shareCount: 0,
      replayCount: 0,
      downloadCount: 0,
    });
  }
}

/** Send a public chat message (only while the broadcast is live). */
export const send = mutation({
  args: {
    broadcastId: v.id("broadcasts"),
    senderName: v.string(),
    text: v.string(),
  },
  handler: async (ctx, args) => {
    const broadcast = await ctx.db.get(args.broadcastId);
    if (!broadcast) {
      throw new ConvexError("Broadcast not found");
    }
    if (broadcast.status !== "live") {
      throw new ConvexError("Live chat is only available during live broadcasts");
    }

    const senderName = args.senderName.trim() || "Guest";
    const text = args.text.trim();
    if (!text) {
      throw new ConvexError("Message cannot be empty");
    }

    const messageId = await ctx.db.insert("messages", {
      broadcastId: args.broadcastId,
      senderName,
      text,
      createdAt: Date.now(),
    });

    await incrementMessageCount(ctx, args.broadcastId);
    return messageId;
  },
});

/** List public chat messages for a broadcast, oldest first. */
export const listByBroadcast = query({
  args: {
    broadcastId: v.id("broadcasts"),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const query = ctx.db
      .query("messages")
      .withIndex("by_broadcastId", (q) =>
        q.eq("broadcastId", args.broadcastId),
      )
      .order("asc");

    return args.limit ? await query.take(args.limit) : await query.collect();
  },
});
