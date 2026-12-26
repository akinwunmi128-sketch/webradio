"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation } from "convex/react";
import {
  Check,
  Download,
  Heart,
  MessageCircle,
  MessageSquare,
  Share2,
  Users,
} from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from "@/lib/admin-constants";
import type { ListenerAnalytics } from "./types";

const LIKE_WINDOW_MS = 4000;

type Props = {
  broadcastId: Id<"broadcasts">;
  title: string;
  analytics: ListenerAnalytics | undefined;
  sharePath?: string;
};

export default function EngagementBar({
  broadcastId,
  title,
  analytics,
  sharePath,
}: Props) {
  const incrementLikeCount = useMutation(api.analytics.incrementLikeCount);
  const incrementShareCount = useMutation(api.analytics.incrementShareCount);

  const [liked, setLiked] = useState(false);
  const [likeCooldown, setLikeCooldown] = useState(false);
  const [shareLabel, setShareLabel] = useState<string | null>(null);
  const lastLikeRef = useRef(0);

  useEffect(() => {
    queueMicrotask(() => {
      try {
        setLiked(sessionStorage.getItem(`webradio_liked_${broadcastId}`) === "1");
      } catch {
        // sessionStorage may be unavailable in private browsing.
      }
      setLikeCooldown(false);
      setShareLabel(null);
      lastLikeRef.current = 0;
    });
  }, [broadcastId]);

  useEffect(() => {
    if (!shareLabel) return;
    const timer = setTimeout(() => setShareLabel(null), 2200);
    return () => clearTimeout(timer);
  }, [shareLabel]);

  const handleLike = async () => {
    const now = Date.now();
    if (liked || likeCooldown || now - lastLikeRef.current < LIKE_WINDOW_MS) return;
    lastLikeRef.current = now;
    setLikeCooldown(true);
    try {
      await incrementLikeCount({ broadcastId });
      setLiked(true);
      try {
        sessionStorage.setItem(`webradio_liked_${broadcastId}`, "1");
      } catch {
        // Ignore storage failures.
      }
    } finally {
      setTimeout(() => setLikeCooldown(false), LIKE_WINDOW_MS);
    }
  };

  const handleShare = async () => {
    const url = new URL(sharePath ?? window.location.pathname, window.location.origin).toString();
    let shared = false;

    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({ title, text: `Listen to ${title} on WebRadio`, url });
        shared = true;
      } catch (error) {
        // User cancelling the native share sheet is not a failure; fall back to copy.
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }

    if (!shared) {
      try {
        await navigator.clipboard.writeText(url);
        shared = true;
      } catch {
        // Clipboard blocked; still count an attempted share via prompt fallback.
        window.prompt("Copy this broadcast link:", url);
        shared = true;
      }
    }

    if (shared) {
      setShareLabel("Copied!");
      incrementShareCount({ broadcastId }).catch(() => undefined);
    }
  };

  const stats = [
    { label: "Active Listeners", value: analytics?.activeListeners ?? 0, icon: Users },
    { label: "Likes", value: analytics?.likeCount ?? 0, icon: Heart },
    { label: "Comments", value: analytics?.commentCount ?? 0, icon: MessageSquare },
    { label: "Shares", value: analytics?.shareCount ?? 0, icon: Share2 },
    { label: "Downloads", value: analytics?.downloadCount ?? 0, icon: Download },
  ];

  return (
    <section data-tour="listener-counters" className="space-y-2">
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={() => void handleLike()}
          disabled={liked || likeCooldown}
          className={
            liked
              ? "inline-flex items-center justify-center gap-2 rounded-lg border border-[#3B3BF5] bg-[#0A08AB]/25 px-4 py-2.5 text-sm font-semibold text-[#C6C6FF]"
              : PRIMARY_BUTTON
          }
        >
          <Heart className={`h-4 w-4 ${liked ? "fill-current" : ""}`} />
          {liked ? "Liked" : "Like"}
        </button>
        <button
          type="button"
          data-tour="share-link"
          onClick={() => void handleShare()}
          className={SECONDARY_BUTTON}
        >
          {shareLabel ? (
            <Check className="h-4 w-4 text-emerald-400" />
          ) : (
            <Share2 className="h-4 w-4" />
          )}
          {shareLabel ?? "Share"}
        </button>
        <button
          type="button"
          onClick={() => document.querySelector<HTMLButtonElement>('[data-tour="comments"]')?.click()}
          className={SECONDARY_BUTTON}
        >
          <MessageCircle className="h-4 w-4" /> Comment
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-1 py-1.5 text-xs text-[var(--text-muted)]">
        {stats.map(({ label, value, icon: Icon }) => (
          <span
            key={label}
            aria-label={`${label}: ${value}`}
            title={label}
            className="inline-flex items-center gap-1.5"
          >
            <Icon className="h-3.5 w-3.5 shrink-0 text-[#5B5BFF]" />
            <span className="font-mono font-semibold text-[var(--text)]">{value}</span>
          </span>
        ))}
      </div>
    </section>
  );
}
