"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { Megaphone, Save } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Doc } from "@/convex/_generated/dataModel";
import { SECONDARY_BUTTON } from "@/lib/admin-constants";

export default function AnnouncementEditor({
  broadcast,
  station,
  onNotice,
}: {
  broadcast: Doc<"broadcasts">;
  station: Doc<"stations"> | null | undefined;
  onNotice: (message: string, kind?: "error" | "success" | "info") => void;
}) {
  const updateSettings = useMutation(api.broadcasts.updateSettings);
  const updateStation = useMutation(api.stations.updateAnnouncement);
  const [scope, setScope] = useState<"event" | "station">("event");
  const [message, setMessage] = useState(broadcast.announcement ?? station?.announcement ?? "");
  const [durationMode, setDurationMode] = useState<"permanent" | "temporary">(
    broadcast.announcementDurationMode ?? station?.announcementDurationMode ?? "permanent",
  );
  const [durationSeconds, setDurationSeconds] = useState(
    Math.round((broadcast.announcementDurationMs ?? station?.announcementDurationMs ?? 30000) / 1000),
  );
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      const durationMs = Math.min(86400, Math.max(5, durationSeconds)) * 1000;
      if (scope === "event") {
        await updateSettings({
          code: broadcast.code,
          announcement: message,
          announcementScope: "event",
          announcementDurationMode: durationMode,
          announcementDurationMs: durationMs,
        });
      } else {
        await updateStation({ message, durationMode, durationMs });
        await updateSettings({ code: broadcast.code, announcement: "" });
      }
      onNotice("Announcement saved", "success");
    } catch (error) {
      onNotice((error as Error).message, "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section data-tour="announcement-editor" className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
      <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-[var(--text)]">
        <Megaphone className="h-4 w-4 text-[#5B5BFF]" /> Listener Info / Announcement
      </div>
      <label className="mb-2 block text-xs font-medium text-[var(--text-muted)]" htmlFor="announcement-message">Message</label>
      <textarea id="announcement-message" value={message} onChange={e => setMessage(e.target.value)} maxLength={500} rows={3} placeholder="Share an update with listeners…" className="w-full resize-y rounded-lg border border-[var(--border-strong)] bg-[var(--surface-2)] px-3 py-2 text-sm text-[var(--text)] outline-none focus:border-[#3B3BF5]" />
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <label className="text-xs text-[var(--text-muted)]">Scope
          <select value={scope} onChange={e => setScope(e.target.value as "event" | "station")} className="mt-1 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface-2)] px-2.5 py-2 text-sm text-[var(--text)]">
            <option value="event">This event</option>
            <option value="station" disabled={!station}>Whole station</option>
          </select>
        </label>
        <label className="text-xs text-[var(--text-muted)]">Duration
          <select value={durationMode} onChange={e => setDurationMode(e.target.value as "permanent" | "temporary")} className="mt-1 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface-2)] px-2.5 py-2 text-sm text-[var(--text)]">
            <option value="permanent">Permanent</option>
            <option value="temporary">Temporary after tuning in</option>
          </select>
        </label>
        {durationMode === "temporary" && <label className="text-xs text-[var(--text-muted)]">Dismiss after (seconds)
          <input type="number" min={5} max={86400} value={durationSeconds} onChange={e => setDurationSeconds(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface-2)] px-2.5 py-2 text-sm text-[var(--text)]" />
        </label>}
      </div>
      <button type="button" onClick={() => void save()} disabled={saving} className={SECONDARY_BUTTON + " mt-3"}>
        <Save className="h-4 w-4" /> {saving ? "Saving…" : "Save announcement"}
      </button>
    </section>
  );
}
