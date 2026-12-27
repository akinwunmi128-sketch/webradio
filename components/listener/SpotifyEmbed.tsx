"use client";

import { useMemo, useState } from "react";
import { ChevronDown, ExternalLink, Music2 } from "lucide-react";

function spotifyEmbedUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.hostname !== "open.spotify.com" && url.hostname !== "spotify.com") return null;
    const parts = url.pathname.split("/").filter(Boolean);
    const kindIndex = parts.findIndex(part => ["track", "album", "playlist"].includes(part));
    if (kindIndex < 0) return null;
    const kind = parts[kindIndex];
    const id = parts[kindIndex + 1];
    if (!id || !/^[A-Za-z0-9]+$/.test(id)) return null;
    return `https://open.spotify.com/embed/${kind}/${id}`;
  } catch { return null; }
}

export default function SpotifyEmbed({ url, defaultOpen = false, primary = false }: { url?: string | null; defaultOpen?: boolean; primary?: boolean }) {
  const embed = useMemo(() => url ? spotifyEmbedUrl(url) : null, [url]);
  const [open, setOpen] = useState(defaultOpen);
  if (!embed || !url) return null;
  return (
    <section className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
      <button type="button" aria-expanded={open} onClick={() => setOpen(value => !value)} className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm font-semibold text-[var(--text)]">
        <Music2 className="h-4 w-4 text-[#5B5BFF]" /> Spotify player <ChevronDown className={`ml-auto h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <div className="border-t border-[var(--border)] p-3">
        <iframe title="Spotify embed player" src={embed} className="h-[152px] w-full rounded-lg" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy" />
        <p className="mt-2 flex flex-wrap items-center gap-1 text-[11px] text-[var(--text-muted)]">This embed plays directly via Spotify.{primary && " Press Play if your browser blocks autoplay."} <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline underline-offset-2">Open Spotify <ExternalLink className="h-3 w-3" /></a></p>
      </div>}
    </section>
  );
}
