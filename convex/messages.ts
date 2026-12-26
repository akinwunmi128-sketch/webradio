import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx } from "./_generated/server";

const MAX_TEXT_LENGTH = 500;
const MAX_NAME_LENGTH = 32;
const DEFAULT_SENDER_NAME = "Listener";

function validateChatInput(senderName: string, text: string) {
  const trimmedText = text.trim();
  if (!trimmedText) {
    throw new ConvexError("Message cannot be empty");
  }
  if (trimmedText.length > MAX_TEXT_LENGTH) {
    throw new ConvexError(`Message must be ${MAX_TEXT_LENGTH} characters or fewer`);
  }
  const trimmedName =
    senderName.trim().slice(0, MAX_NAME_LENGTH) || DEFAULT_SENDER_NAME;
  return { senderName: trimmedName, text: trimmedText };
}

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

async function insertChatMessage(
  ctx: MutationCtx,
  args: { broadcastId: Id<"broadcasts">; senderName: string; text: string },
) {
  const broadcast = await ctx.db.get(args.broadcastId);
  if (!broadcast) {
    throw new ConvexError("Broadcast not found");
  }
  const premiereActive =
    broadcast.broadcastMode === "premiere" &&
    broadcast.status === "scheduled" &&
    broadcast.scheduledFor <= Date.now();
  if (broadcast.status !== "live" && !premiereActive) {
    throw new ConvexError("Live chat is only available while live or premiere is playing");
  }

  const { senderName, text } = validateChatInput(args.senderName, args.text);
  const now = Date.now();
  const origin = broadcast.startedAt ?? (premiereActive ? broadcast.scheduledFor : undefined);
  const offsetMs = origin ? Math.max(0, now - origin) : undefined;

  const messageId = await ctx.db.insert("messages", {
    broadcastId: args.broadcastId,
    senderName,
    text,
    createdAt: now,
    offsetMs,
  });

  await incrementMessageCount(ctx, args.broadcastId);
  return messageId;
}

/** Send a public live chat message (only while the broadcast is live). */
export const send = mutation({
  args: {
    broadcastId: v.id("broadcasts"),
    senderName: v.string(),
    text: v.string(),
  },
  handler: (ctx, args) => insertChatMessage(ctx, args),
});

/** Public mutation: send a live chat message with replay-sync offset (zero auth required). */
export const sendChatMessage = mutation({
  args: {
    broadcastId: v.id("broadcasts"),
    senderName: v.string(),
    text: v.string(),
  },
  handler: (ctx, args) => insertChatMessage(ctx, args),
});

/** Public query: all live chat messages for a broadcast, ordered chronologically. */
export const listChatMessages = query({
  args: { broadcastId: v.id("broadcasts") },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("messages")
      .withIndex("by_broadcastId_createdAt", (q) =>
        q.eq("broadcastId", args.broadcastId),
      )
      .order("asc")
      .collect();
  },
});

/** List public chat messages for a broadcast, oldest first. */
export const listByBroadcast = query({
  args: {
    broadcastId: v.id("broadcasts"),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const chatQuery = ctx.db
      .query("messages")
      .withIndex("by_broadcastId", (q) =>
        q.eq("broadcastId", args.broadcastId),
      )
      .order("asc");

    return args.limit
      ? await chatQuery.take(args.limit)
      : await chatQuery.collect();
  },
});

/** Owner moderation: delete a live chat message from your own broadcast. */
export const deleteChatMessage = mutation({
  args: { messageId: v.id("messages") },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new ConvexError("Authentication required");
    }
    const message = await ctx.db.get(args.messageId);
    if (!message) {
      throw new ConvexError("Message not found");
    }
    const broadcast = await ctx.db.get(message.broadcastId);
    if (!broadcast || broadcast.ownerId !== userId) {
      throw new ConvexError("You do not have permission to moderate this broadcast");
    }
    await ctx.db.delete(args.messageId);
    return args.messageId;
  },
});
