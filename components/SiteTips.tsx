"use client";

import { useEffect, useState } from "react";
import { Lightbulb, RotateCcw, X } from "lucide-react";

const TIP_PREFIX = "webradio-tip-";

export function SiteTip({ id, children, tourTarget }: { id: string; children: string; tourTarget?: string }) {
  const key = `${TIP_PREFIX}${id}`;
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const refresh = () => {
      try { setVisible(localStorage.getItem(key) !== "dismissed"); }
      catch { setVisible(true); }
    };
    refresh();
    window.addEventListener("webradio-tips-reset", refresh);
    return () => window.removeEventListener("webradio-tips-reset", refresh);
  }, [key]);
  if (!visible) return null;
  return (
    <aside data-tour={tourTarget} className="flex items-start gap-2 rounded-lg border border-[#0A08AB]/30 bg-[#0A08AB]/[0.07] px-3 py-2 text-xs leading-relaxed text-[var(--text)]">
      <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0A08AB]" />
      <span className="flex-1">{children}</span>
      <button type="button" aria-label="Dismiss tip" onClick={() => { setVisible(false); try { localStorage.setItem(key, "dismissed"); } catch {} }} className="shrink-0 rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--text)]"><X className="h-3.5 w-3.5" /></button>
    </aside>
  );
}

export function SiteTipsControl() {
  const reset = () => {
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const key = localStorage.key(i);
        if (key?.startsWith(TIP_PREFIX)) localStorage.removeItem(key);
      }
    } catch {}
    window.dispatchEvent(new Event("webradio-tips-reset"));
  };
  return <button type="button" onClick={reset} title="Show dismissed tips again" aria-label="Show tips" className="inline-flex h-9 items-center gap-1 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-2)] px-2.5 text-xs font-semibold text-[var(--text)] transition hover:border-[#3B3BF5]"><RotateCcw className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Show tips</span></button>;
}
