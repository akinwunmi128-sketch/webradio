"use client";

import { useEffect, useState } from "react";
import { Megaphone, X } from "lucide-react";

export default function AnnouncementBanner({
  message,
  durationMode,
  durationMs,
  scope,
}: {
  message?: string | null;
  durationMode?: "permanent" | "temporary";
  durationMs?: number;
  scope?: "event" | "station";
}) {
  const [dismissedMessage, setDismissedMessage] = useState<string | null>(null);
  useEffect(() => {
    if (!message || durationMode !== "temporary") return;
    const timer = window.setTimeout(() => setDismissedMessage(message), Math.max(5000, durationMs ?? 30000));
    return () => window.clearTimeout(timer);
  }, [message, durationMode, durationMs]);
  if (!message || dismissedMessage === message) return null;
  return (
    <aside data-tour="announcement-banner" role="status" className="flex items-start gap-3 rounded-xl border border-[#3B3BF5]/50 bg-[#0A08AB]/10 px-4 py-3 text-sm text-[var(--text)]">
      <Megaphone className="mt-0.5 h-4 w-4 shrink-0 text-[#5B5BFF]" />
      <span className="sr-only">{scope === "station" ? "Station announcement" : "Event announcement"}</span>
      <p className="min-w-0 flex-1 whitespace-pre-wrap leading-relaxed">{message}</p>
      <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">{scope === "station" ? "Station" : "Event"}</span>
      <button type="button" onClick={() => setDismissedMessage(message)} aria-label="Dismiss announcement" className="shrink-0 rounded p-1 text-[var(--text-muted)] hover:text-[var(--text)]"><X className="h-4 w-4" /></button>
    </aside>
  );
}
