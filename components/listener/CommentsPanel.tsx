"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useMutation } from "convex/react";
import { Send, User } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import { INPUT_CLASS, PRIMARY_BUTTON } from "@/lib/admin-constants";
import { formatRelativeTime } from "@/lib/listener-utils";

type Props = {
  broadcastId: Id<"broadcasts">;
  comments: Doc<"comments">[] | undefined;
  displayName: string;
  onDisplayNameChange: (name: string) => void;
};

export default function CommentsPanel({
  broadcastId,
  comments,
  displayName,
  onDisplayNameChange,
}: Props) {
  const postComment = useMutation(api.community.postComment);

  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const list = useMemo(() => comments ?? [], [comments]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setSending(true);
    setError("");
    try {
      await postComment({
        broadcastId,
        authorName: displayName.trim() || "Listener",
        text: trimmed.slice(0, 500),
      });
      setText("");
      setNow(Date.now());
    } catch (err) {
      setError((err as Error).message || "Could not post comment");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-[#242A27] px-5 py-3">
        <p className="text-xs text-[#8D9893]">
          Public comments, shoutouts, and feedback — always open, no login needed.
        </p>
        <label
          className="mt-2 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-[#8D9893]"
          htmlFor="comment-display-name"
        >
          <User className="h-3 w-3" /> Name (optional)
        </label>
        <input
          id="comment-display-name"
          className={INPUT_CLASS + " mt-1 py-1.5 text-xs"}
          value={displayName}
          maxLength={32}
          onChange={(e) => onDisplayNameChange(e.target.value)}
          placeholder="Listener"
        />
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
        {comments === undefined ? (
          <p className="text-sm text-[#7F8B86]">Loading comments…</p>
        ) : list.length === 0 ? (
          <p className="text-sm text-[#7F8B86]">
            No comments yet — leave the first shoutout!
          </p>
        ) : (
          list.map((comment) => (
            <div
              key={comment._id}
              className="rounded-xl border border-[#242A27] bg-[#161A18] px-3.5 py-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-[#D6DEDA]">
                    {comment.authorName}
                  </span>
                  {comment.isBroadcaster && (
                    <span className="rounded bg-[#0A08AB] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                      Host
                    </span>
                  )}
                </div>
                <span className="text-[10px] text-[#69726E]">
                  {formatRelativeTime(comment.createdAt, now)}
                </span>
              </div>
              <p className="mt-1 break-words text-sm text-[#E4EAE7]">{comment.text}</p>
            </div>
          ))
        )}
      </div>

      <form onSubmit={handleSubmit} className="border-t border-[#242A27] p-4">
        <div className="flex gap-2">
          <input
            className={INPUT_CLASS}
            value={text}
            maxLength={500}
            onChange={(e) => setText(e.target.value)}
            placeholder="Write a public comment…"
            aria-label="Public comment"
          />
          <button
            type="submit"
            disabled={sending || !text.trim()}
            className={PRIMARY_BUTTON + " shrink-0 px-3.5"}
            aria-label="Post comment"
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
        {error && <p className="mt-2 text-xs text-red-400">{error}</p>}
      </form>
    </div>
  );
}
