"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery } from "convex/react";
import { MessageSquare, Send, User } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import {
  INPUT_CLASS,
  LABEL_CLASS,
  PRIMARY_BUTTON,
} from "@/lib/admin-constants";
import { DISPLAY_NAME_KEY, formatTimeLabel } from "@/lib/listener-utils";

type Props = {
  broadcastId: Id<"broadcasts">;
};

export default function LiveChat({ broadcastId }: Props) {
  const messages = useQuery(api.messages.listByBroadcast, {
    broadcastId,
    limit: 200,
  });
  const sendMessage = useMutation(api.messages.send);

  const [displayName, setDisplayName] = useState("Guest");
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    queueMicrotask(() => {
      try {
        const saved = sessionStorage.getItem(DISPLAY_NAME_KEY);
        if (saved) setDisplayName(saved);
      } catch {
        // sessionStorage may be unavailable.
      }
    });
  }, []);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages?.length]);

  const updateName = (name: string) => {
    setDisplayName(name);
    try {
      sessionStorage.setItem(DISPLAY_NAME_KEY, name);
    } catch {
      // Ignore storage failures.
    }
  };

  const handleSend = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setSending(true);
    setError("");
    try {
      await sendMessage({
        broadcastId,
        senderName: displayName.trim() || "Guest",
        text: trimmed.slice(0, 500),
      });
      setText("");
    } catch (err) {
      setError((err as Error).message || "Could not send message");
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="flex h-[460px] flex-col rounded-2xl border border-[#242A27] bg-[#121514]">
      <div className="flex items-center justify-between border-b border-[#242A27] px-5 py-3.5">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <MessageSquare className="h-4 w-4 text-[#5B5BFF]" />
          Public Live Chat
        </div>
        <span className="text-[11px] text-[#7F8B86]">
          {messages?.length ?? 0} comments
        </span>
      </div>

      <div className="border-b border-[#242A27] px-5 py-3">
        <label className={LABEL_CLASS + " mb-1 flex items-center gap-1.5"} htmlFor="chat-name">
          <User className="h-3 w-3" /> Display name (optional)
        </label>
        <input
          id="chat-name"
          className={INPUT_CLASS + " py-1.5 text-xs"}
          value={displayName}
          maxLength={32}
          onChange={(e) => updateName(e.target.value)}
          placeholder="Guest"
        />
      </div>

      <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
        {messages === undefined ? (
          <p className="text-sm text-[#7F8B86]">Loading comments…</p>
        ) : messages.length === 0 ? (
          <p className="text-sm text-[#7F8B86]">
            No comments yet — be the first to say hello!
          </p>
        ) : (
          messages.map((message) => (
            <div key={message._id} className="rounded-xl border border-[#242A27] bg-[#161A18] px-3.5 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#B8B8FF]">
                  {message.senderName}
                </span>
                <span className="text-[10px] text-[#69726E]">
                  {formatTimeLabel(message.createdAt)}
                </span>
              </div>
              <p className="mt-1 break-words text-sm text-[#E4EAE7]">{message.text}</p>
            </div>
          ))
        )}
      </div>

      <form onSubmit={handleSend} className="border-t border-[#242A27] p-4">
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
            aria-label="Send comment"
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
        {error && <p className="mt-2 text-xs text-red-400">{error}</p>}
      </form>
    </section>
  );
}
