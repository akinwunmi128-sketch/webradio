"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useMutation } from "convex/react";
import { History, MessageSquare, Send, User } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import {
  INPUT_CLASS,
  PRIMARY_BUTTON,
} from "@/lib/admin-constants";
import { formatClock, formatTimeLabel } from "@/lib/listener-utils";

export type ChatStatus = "live" | "replay" | "scheduled";

type Props = {
  broadcastId: Id<"broadcasts">;
  messages: Doc<"messages">[] | undefined;
  status: ChatStatus;
  displayName: string;
  onDisplayNameChange: (name: string) => void;
  syncWithReplay?: boolean;
  replayTimeMs?: number;
  onSwitchToComments?: () => void;
};

export default function LiveChat({
  broadcastId,
  messages,
  status,
  displayName,
  onDisplayNameChange,
  syncWithReplay = false,
  replayTimeMs = 0,
  onSwitchToComments,
}: Props) {
  const sendMessage = useMutation(api.messages.sendChatMessage);

  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const listRef = useRef<HTMLDivElement | null>(null);

  const allMessages = useMemo(() => messages ?? [], [messages]);
  const hasOffsets = useMemo(
    () => allMessages.some((m) => typeof m.offsetMs === "number"),
    [allMessages],
  );
  const visibleMessages = useMemo(() => {
    if (status !== "replay" || !syncWithReplay || !hasOffsets) return allMessages;
    return allMessages.filter(
      (m) => m.offsetMs === undefined || m.offsetMs <= replayTimeMs,
    );
  }, [allMessages, hasOffsets, replayTimeMs, status, syncWithReplay]);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [visibleMessages.length, status]);

  const handleSend = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || sending || status !== "live") return;
    setSending(true);
    setError("");
    try {
      await sendMessage({
        broadcastId,
        senderName: displayName.trim() || "Listener",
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
    <div className="flex h-full flex-col">
      {status === "replay" && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#242A27] bg-[#161A18]/70 px-5 py-2.5">
          <span className="inline-flex items-center gap-2 text-xs text-[#9BA5A0]">
            <History className="h-3.5 w-3.5 text-[#6E6EFF]" />
            Showing archived live chat from the broadcast.
          </span>
          {syncWithReplay && hasOffsets && (
            <span className="font-mono text-[11px] text-[#7F8B86]">
              Synced at {formatClock(Math.floor(replayTimeMs / 1000))}
            </span>
          )}
        </div>
      )}

      {status === "live" && (
        <div className="border-b border-[#242A27] px-5 py-3">
          <label
            className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-[#8D9893]"
            htmlFor="chat-display-name"
          >
            <User className="h-3 w-3" /> Display name (optional)
          </label>
          <input
            id="chat-display-name"
            className={INPUT_CLASS + " mt-1 py-1.5 text-xs"}
            value={displayName}
            maxLength={32}
            onChange={(e) => onDisplayNameChange(e.target.value)}
            placeholder="Listener"
          />
        </div>
      )}

      <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
        {status === "scheduled" ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0A08AB]/25 text-[#B8B8FF]">
              <MessageSquare className="h-5 w-5" />
            </span>
            <p className="mt-3 text-sm font-medium text-white">
              Live chat opens when the broadcast goes live
            </p>
            <p className="mt-1 max-w-xs text-xs leading-relaxed text-[#8D9893]">
              In the meantime, drop a shoutout in the Comments tab so the host sees it.
            </p>
            {onSwitchToComments && (
              <button
                type="button"
                onClick={onSwitchToComments}
                className="mt-4 rounded-lg border border-[#3B3BF5] bg-[#0A08AB]/25 px-3.5 py-1.5 text-xs font-semibold text-[#C6C6FF] transition hover:bg-[#0A08AB]/45"
              >
                Open Comments
              </button>
            )}
          </div>
        ) : messages === undefined ? (
          <p className="text-sm text-[#7F8B86]">Loading live chat…</p>
        ) : visibleMessages.length === 0 ? (
          <p className="text-sm text-[#7F8B86]">
            {status === "live"
              ? "No messages yet — be the first to say hello!"
              : syncWithReplay && hasOffsets
                ? "No chat messages at this point in the replay. Keep listening…"
                : "No live chat was recorded for this broadcast."}
          </p>
        ) : (
          visibleMessages.map((message) => (
            <div
              key={message._id}
              className="rounded-xl border border-[#242A27] bg-[#161A18] px-3.5 py-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#B8B8FF]">
                  {message.senderName}
                </span>
                <span className="text-[10px] text-[#69726E]">
                  {status === "replay" && typeof message.offsetMs === "number"
                    ? formatClock(Math.floor(message.offsetMs / 1000))
                    : formatTimeLabel(message.createdAt)}
                </span>
              </div>
              <p className="mt-1 break-words text-sm text-[#E4EAE7]">{message.text}</p>
            </div>
          ))
        )}
      </div>

      {status === "live" && (
        <form onSubmit={handleSend} className="border-t border-[#242A27] p-4">
          <div className="flex gap-2">
            <input
              className={INPUT_CLASS}
              value={text}
              maxLength={500}
              onChange={(e) => setText(e.target.value)}
              placeholder="Write a live chat message…"
              aria-label="Live chat message"
            />
            <button
              type="submit"
              disabled={sending || !text.trim()}
              className={PRIMARY_BUTTON + " shrink-0 px-3.5"}
              aria-label="Send live chat message"
            >
              <Send className="h-4 w-4" />
            </button>
          </div>
          {error && <p className="mt-2 text-xs text-red-400">{error}</p>}
        </form>
      )}
    </div>
  );
}
