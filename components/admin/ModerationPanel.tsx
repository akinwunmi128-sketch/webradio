"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { History, MessageSquare, Trash2 } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Doc } from "@/convex/_generated/dataModel";
import { formatTimeLabel } from "@/lib/listener-utils";

type NoticeKind = "error" | "success" | "info";

type Props = {
  broadcast: Doc<"broadcasts">;
  onNotice: (message: string, kind?: NoticeKind) => void;
};

type Tab = "chat" | "comments";

export default function ModerationPanel({ broadcast, onNotice }: Props) {
  const chatMessages = useQuery(api.messages.listChatMessages, {
    broadcastId: broadcast._id,
  });
  const comments = useQuery(api.community.listComments, {
    broadcastId: broadcast._id,
  });
  const deleteChatMessage = useMutation(api.messages.deleteChatMessage);
  const deleteComment = useMutation(api.community.deleteComment);

  const [tab, setTab] = useState<Tab>("chat");
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleDeleteChat = async (id: Doc<"messages">["_id"]) => {
    setBusyId(id);
    try {
      await deleteChatMessage({ messageId: id });
      onNotice("Live chat message removed", "success");
    } catch (error) {
      onNotice((error as Error).message, "error");
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteComment = async (id: Doc<"comments">["_id"]) => {
    setBusyId(id);
    try {
      await deleteComment({ commentId: id });
      onNotice("Comment removed", "success");
    } catch (error) {
      onNotice((error as Error).message, "error");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section
      data-tour="moderation"
      className="rounded-2xl border border-[#242A27] bg-[#121514] p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#7F8B86]">
            Community Moderation
          </p>
          <h2 className="mt-1 flex items-center gap-2 text-xl font-semibold text-white">
            <MessageSquare className="h-5 w-5 text-[#5B5BFF]" /> Live Chat &amp; Comments
          </h2>
          <p className="mt-1.5 text-xs text-[#9BA5A0]">
            Remove spam from your own broadcast&apos;s archived live chat or public comments.
          </p>
        </div>
      </div>

      <div className="mt-5 flex items-center gap-1 rounded-xl border border-[#242A27] bg-[#0D0F0E] p-1">
        <button
          type="button"
          onClick={() => setTab("chat")}
          className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition ${
            tab === "chat"
              ? "bg-[#0A08AB] text-white"
              : "text-[#9BA5A0] hover:text-white"
          }`}
        >
          <History className="h-3.5 w-3.5" />
          Live Chat ({chatMessages?.length ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setTab("comments")}
          className={`flex-1 rounded-lg px-3 py-2 text-xs font-semibold transition ${
            tab === "comments"
              ? "bg-[#0A08AB] text-white"
              : "text-[#9BA5A0] hover:text-white"
          }`}
        >
          Comments ({comments?.length ?? 0})
        </button>
      </div>

      <div className="mt-4 max-h-[420px] space-y-2 overflow-y-auto pr-1">
        {tab === "chat" ? (
          chatMessages === undefined ? (
            <p className="text-sm text-[#7F8B86]">Loading live chat…</p>
          ) : chatMessages.length === 0 ? (
            <p className="rounded-xl border border-[#242A27] bg-[#161A18] px-4 py-5 text-center text-sm text-[#7F8B86]">
              No live chat messages yet.
            </p>
          ) : (
            [...chatMessages].reverse().map((message) => (
              <div
                key={message._id}
                className="flex items-start gap-3 rounded-xl border border-[#242A27] bg-[#161A18] px-3.5 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-[#B8B8FF]">
                      {message.senderName}
                    </span>
                    <span className="text-[10px] text-[#69726E]">
                      {typeof message.offsetMs === "number"
                        ? `+${Math.floor(message.offsetMs / 1000)}s`
                        : formatTimeLabel(message.createdAt)}
                    </span>
                  </div>
                  <p className="mt-1 break-words text-sm text-[#E4EAE7]">{message.text}</p>
                </div>
                <button
                  type="button"
                  disabled={busyId === message._id}
                  onClick={() => void handleDeleteChat(message._id)}
                  aria-label={`Delete message from ${message.senderName}`}
                  className="shrink-0 rounded-md border border-[#2A302D] bg-[#121514] p-1.5 text-red-400 transition hover:border-red-500/60 hover:text-red-300 disabled:opacity-40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )
        ) : comments === undefined ? (
          <p className="text-sm text-[#7F8B86]">Loading comments…</p>
        ) : comments.length === 0 ? (
          <p className="rounded-xl border border-[#242A27] bg-[#161A18] px-4 py-5 text-center text-sm text-[#7F8B86]">
            No public comments yet.
          </p>
        ) : (
          comments.map((comment) => (
            <div
              key={comment._id}
              className="flex items-start gap-3 rounded-xl border border-[#242A27] bg-[#161A18] px-3.5 py-2.5"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-[#D6DEDA]">
                    {comment.authorName}
                  </span>
                  {comment.isBroadcaster && (
                    <span className="rounded bg-[#0A08AB] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                      Host
                    </span>
                  )}
                  <span className="text-[10px] text-[#69726E]">
                    {formatTimeLabel(comment.createdAt)}
                  </span>
                </div>
                <p className="mt-1 break-words text-sm text-[#E4EAE7]">{comment.text}</p>
              </div>
              <button
                type="button"
                disabled={busyId === comment._id}
                onClick={() => void handleDeleteComment(comment._id)}
                aria-label={`Delete comment from ${comment.authorName}`}
                className="shrink-0 rounded-md border border-[#2A302D] bg-[#121514] p-1.5 text-red-400 transition hover:border-red-500/60 hover:text-red-300 disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
