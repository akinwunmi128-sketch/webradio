"use client";

import { useEffect, useState } from "react";
import { useQuery } from "convex/react";
import { History, MessageSquare } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import {
  getSavedDisplayName,
  saveDisplayName,
} from "@/lib/listener-utils";
import CommentsPanel from "./CommentsPanel";
import LiveChat, { type ChatStatus } from "./LiveChat";

type Status = "scheduled" | "queued" | "live" | "ended" | "expired";

type Props = {
  broadcastId: Id<"broadcasts">;
  status: Status;
  hasReplayAudio?: boolean;
  replayTimeMs?: number;
};

type Tab = "chat" | "comments";

export default function CommunityPanel({
  broadcastId,
  status,
  hasReplayAudio = false,
  replayTimeMs = 0,
}: Props) {
  const chatMessages = useQuery(api.messages.listChatMessages, { broadcastId });
  const comments = useQuery(api.community.listComments, { broadcastId });

  const [tab, setTab] = useState<Tab>("chat");
  const [displayName, setDisplayName] = useState("");
  const [syncWithReplay, setSyncWithReplay] = useState(hasReplayAudio);

  useEffect(() => {
    queueMicrotask(() => setDisplayName(getSavedDisplayName()));
  }, []);

  useEffect(() => {
    queueMicrotask(() => setSyncWithReplay(hasReplayAudio));
  }, [hasReplayAudio]);

  const updateDisplayName = (name: string) => {
    setDisplayName(name);
    saveDisplayName(name.trim());
  };

  const chatStatus: ChatStatus =
    status === "live" ? "live" : status === "scheduled" || status === "queued" ? "scheduled" : "replay";

  return (
    <section className="flex h-[560px] flex-col overflow-hidden rounded-2xl border border-[#242A27] bg-[#121514]">
      {/* Clean tab bar */}
      <div className="flex items-center gap-1 border-b border-[#242A27] bg-[#0D0F0E]/60 px-3 pt-3">
        <button
          type="button"
          data-tour="live-chat"
          onClick={() => setTab("chat")}
          className={`flex items-center gap-2 rounded-t-xl border-x border-t px-4 py-2.5 text-sm font-semibold transition ${
            tab === "chat"
              ? "border-[#2A302D] bg-[#121514] text-white"
              : "border-transparent text-[#8D9893] hover:text-white"
          }`}
        >
          <MessageSquare className="h-4 w-4 text-[#5B5BFF]" />
          Live Chat
          {chatMessages && (
            <span className="rounded-full bg-[#1B201E] px-1.5 py-0.5 font-mono text-[10px] text-[#9BA5A0]">
              {chatMessages.length}
            </span>
          )}
        </button>
        <button
          type="button"
          data-tour="comments"
          onClick={() => setTab("comments")}
          className={`flex items-center gap-2 rounded-t-xl border-x border-t px-4 py-2.5 text-sm font-semibold transition ${
            tab === "comments"
              ? "border-[#2A302D] bg-[#121514] text-white"
              : "border-transparent text-[#8D9893] hover:text-white"
          }`}
        >
          Comments
          {comments && (
            <span className="rounded-full bg-[#1B201E] px-1.5 py-0.5 font-mono text-[10px] text-[#9BA5A0]">
              {comments.length}
            </span>
          )}
        </button>
      </div>

      {/* Replay sync toggle (only for archived live chat with a replay player) */}
      {tab === "chat" && chatStatus === "replay" && hasReplayAudio && (
        <div className="flex items-center justify-between gap-3 border-b border-[#242A27] bg-[#161A18] px-5 py-2.5">
          <span className="inline-flex items-center gap-2 text-xs text-[#C2CBC7]">
            <History className="h-3.5 w-3.5 text-[#6E6EFF]" />
            Sync with replay
          </span>
          <div className="inline-flex rounded-lg border border-[#2A302D] bg-[#0D0F0E] p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setSyncWithReplay(true)}
              className={`rounded-md px-2.5 py-1 font-medium transition ${
                syncWithReplay
                  ? "bg-[#0A08AB] text-white"
                  : "text-[#8D9893] hover:text-white"
              }`}
            >
              On
            </button>
            <button
              type="button"
              onClick={() => setSyncWithReplay(false)}
              className={`rounded-md px-2.5 py-1 font-medium transition ${
                !syncWithReplay
                  ? "bg-[#0A08AB] text-white"
                  : "text-[#8D9893] hover:text-white"
              }`}
            >
              Show all
            </button>
          </div>
        </div>
      )}

      <div className="min-h-0 flex-1">
        {tab === "chat" ? (
          <LiveChat
            broadcastId={broadcastId}
            messages={chatMessages}
            status={chatStatus}
            displayName={displayName}
            onDisplayNameChange={updateDisplayName}
            syncWithReplay={syncWithReplay}
            replayTimeMs={replayTimeMs}
            onSwitchToComments={() => setTab("comments")}
          />
        ) : (
          <CommentsPanel
            broadcastId={broadcastId}
            comments={comments}
            displayName={displayName}
            onDisplayNameChange={updateDisplayName}
          />
        )}
      </div>
    </section>
  );
}
