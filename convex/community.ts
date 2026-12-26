import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";

const MAX_TEXT_LENGTH = 500;
const MAX_NAME_LENGTH = 32;
const DEFAULT_AUTHOR_NAME = "Listener";

/** Public query: persistent post-stream & general comments, newest first. */
export const listComments = query({
  args: { broadcastId: v.id("broadcasts") },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("comments")
      .withIndex("by_broadcastId_createdAt", (q) =>
        q.eq("broadcastId", args.broadcastId),
      )
      .order("desc")
      .collect();
  },
});

/** Public mutation: post a comment anytime (before, during, or after the stream). */
export const postComment = mutation({
  args: {
    broadcastId: v.id("broadcasts"),
    authorName: v.string(),
    text: v.string(),
  },
  handler: async (ctx, args) => {
    const broadcast = await ctx.db.get(args.broadcastId);
    if (!broadcast) {
      throw new ConvexError("Broadcast not found");
    }

    const trimmedText = args.text.trim();
    if (!trimmedText) {
      throw new ConvexError("Comment cannot be empty");
    }
    if (trimmedText.length > MAX_TEXT_LENGTH) {
      throw new ConvexError(`Comment must be ${MAX_TEXT_LENGTH} characters or fewer`);
    }

    const authorName =
      args.authorName.trim().slice(0, MAX_NAME_LENGTH) || DEFAULT_AUTHOR_NAME;
    const userId = await getAuthUserId(ctx);
    const isBroadcaster = Boolean(userId && broadcast.ownerId === userId);

    const commentId = await ctx.db.insert("comments", {
      broadcastId: args.broadcastId,
      authorName,
      text: trimmedText,
      isBroadcaster,
      createdAt: Date.now(),
    });
    const analytics = await ctx.db.query("analytics").withIndex("by_broadcastId", q => q.eq("broadcastId", args.broadcastId)).first();
    if (analytics) await ctx.db.patch(analytics._id, { commentCount: (analytics.commentCount ?? 0) + 1 });
    return commentId;
  },
});

/** Owner moderation: delete a comment from your own broadcast. */
export const deleteComment = mutation({
  args: { commentId: v.id("comments") },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new ConvexError("Authentication required");
    }
    const comment = await ctx.db.get(args.commentId);
    if (!comment) {
      throw new ConvexError("Comment not found");
    }
    const broadcast = await ctx.db.get(comment.broadcastId);
    if (!broadcast || broadcast.ownerId !== userId) {
      throw new ConvexError("You do not have permission to moderate this broadcast");
    }
    await ctx.db.delete(args.commentId);
    const analytics = await ctx.db.query("analytics").withIndex("by_broadcastId", q => q.eq("broadcastId", comment.broadcastId)).first();
    if (analytics) await ctx.db.patch(analytics._id, { commentCount: Math.max(0, (analytics.commentCount ?? 0) - 1) });
    return args.commentId;
  },
});
