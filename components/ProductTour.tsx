"use client";

import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Check, X } from "lucide-react";

export type TourStep = {
  target: string;
  title: string;
  body: string;
};

type Rect = { top: number; left: number; width: number; height: number };

const TOUR_WIDTH = 340;
const TOUR_GAP = 14;
const PADDING = 8;
const EDGE = 12;

type Props = {
  steps: TourStep[];
  storageKey: string;
  autoOffer?: boolean;
  buttonLabel?: string;
  buttonClassName?: string;
  onTourStart?: () => void;
};

export default function ProductTour({
  steps,
  storageKey,
  autoOffer = false,
  buttonLabel = "Guide me",
  buttonClassName = "",
  onTourStart,
}: Props) {
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const [targetState, setTargetState] = useState<"visible" | "unavailable" | "hidden">("visible");

  useEffect(() => {
    let seen = true;
    try {
      seen = localStorage.getItem(storageKey) === "1";
    } catch {
      seen = true;
    }
    if (autoOffer && !seen) {
      const timer = setTimeout(() => setOpen(true), 550);
      return () => clearTimeout(timer);
    }
  }, [autoOffer, storageKey]);

  const finish = useCallback(() => {
    setOpen(false);
    setIndex(0);
    setRect(null);
    try {
      localStorage.setItem(storageKey, "1");
    } catch {
      // localStorage may be unavailable.
    }
  }, [storageKey]);

  const start = useCallback(() => {
    onTourStart?.();
    setIndex(0);
    setOpen(true);
  }, [onTourStart]);

  const step = steps[index];

  const measure = useCallback(() => {
    if (!step) {
      setRect(null);
      return;
    }
    const el = document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`);
    if (!el) {
      setTargetState("unavailable");
      setRect(null);
      return;
    }
    el.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) {
      setTargetState("hidden");
      setRect(null);
      return;
    }
    setTargetState("visible");
    setRect({
      top: r.top - PADDING,
      left: r.left - PADDING,
      width: r.width + PADDING * 2,
      height: r.height + PADDING * 2,
    });
  }, [step]);

  useLayoutEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(() => measure());
    const onScroll = () => measure();
    const onResize = () => measure();
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResize);
    const timer = setTimeout(measure, 350);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
      clearTimeout(timer);
    };
  }, [open, measure]);

  // Derived position avoids an extra render pass in effects.
  const pos = (() => {
    if (typeof window === "undefined") return { top: EDGE, left: EDGE };
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const cardHeight = 210;
    const width = Math.min(TOUR_WIDTH, vw - EDGE * 2);

    let top: number;
    let left: number;

    if (!rect) {
      top = Math.max(EDGE, Math.min(vh - cardHeight - EDGE, (vh - cardHeight) / 2));
      left = Math.max(EDGE, (vw - width) / 2);
    } else {
      const spaceBelow = vh - (rect.top + rect.height) - TOUR_GAP - EDGE;
      const spaceAbove = rect.top - TOUR_GAP - EDGE;
      if (spaceBelow >= cardHeight || spaceBelow >= spaceAbove) {
        top = Math.min(rect.top + rect.height + TOUR_GAP, vh - cardHeight - EDGE);
      } else {
        top = Math.max(EDGE, rect.top - TOUR_GAP - cardHeight);
      }
      left = Math.max(
        EDGE,
        Math.min(vw - width - EDGE, rect.left + rect.width / 2 - width / 2),
      );
    }

    return { top: Math.max(EDGE, top), left };
  })();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish();
      if (e.key === "ArrowRight") setIndex((i) => Math.min(steps.length - 1, i + 1));
      if (e.key === "ArrowLeft") setIndex((i) => Math.max(0, i - 1));
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, finish, steps.length]);

  return (
    <>
      <button
        type="button"
        onClick={start}
        aria-label={buttonLabel === "?" ? "Open site guide" : buttonLabel}
        title={buttonLabel === "?" ? "Open site guide" : undefined}
        className={buttonClassName}
      >
        {buttonLabel}
      </button>

      {open && step && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${buttonLabel}: ${step.title}`}
          className="fixed inset-0 z-[100]"
        >
          {/* Dimmed backdrop with a spotlight cut-out via box-shadow */}
          <div
            className="absolute inset-0 bg-black/70 transition-all duration-200"
            onClick={finish}
            aria-hidden="true"
          />
          {rect && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute rounded-2xl border-2 border-[#3B3BF5] shadow-[0_0_0_9999px_rgba(0,0,0,0.72),0_0_28px_rgba(59,59,245,0.45)] transition-all duration-200"
              style={{
                top: rect.top,
                left: rect.left,
                width: rect.width,
                height: rect.height,
              }}
            />
          )}

          <div
            className="absolute rounded-2xl border border-[#3B3BF5] bg-[var(--surface)] p-5 text-[var(--text)] shadow-2xl"
            style={{
              top: pos.top,
              left: pos.left,
              width: `min(${TOUR_WIDTH}px, calc(100vw - ${EDGE * 2}px))`,
            }}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#6E6EFF]">
                  Step {index + 1} of {steps.length}
                </span>
                <h3 className="mt-1 text-base font-semibold">{step.title}</h3>
              </div>
              <button
                type="button"
                onClick={finish}
                aria-label="Close tour"
                className="rounded-lg p-1 text-[var(--text-muted)] hover:text-[var(--text)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-2.5 text-sm leading-relaxed text-[var(--text-muted)]">
              {step.body}
            </p>
            {targetState !== "visible" && (
              <p className="mt-2 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-2)] px-2.5 py-2 text-xs text-[var(--text-muted)]">
                {targetState === "hidden"
                  ? "This control is hidden in the current mode. Switch modes to see it, or continue the guide."
                  : "This section is not available on the current page. Continue the guide. "}
              </p>
            )}

            <div className="mt-4 flex items-center gap-1.5" aria-label="Tour progress">
              {steps.map((s, i) => (
                <button
                  key={s.target + i}
                  type="button"
                  aria-label={`Go to step ${i + 1}`}
                  onClick={() => setIndex(i)}
                  className={`h-1.5 rounded-full transition-all ${
                    i === index
                      ? "w-6 bg-[#0A08AB]"
                      : "w-1.5 bg-[var(--border-strong)]"
                  }`}
                />
              ))}
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={finish}
                  className="text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text)]"
                >
                  Skip
                </button>
                {index > 0 && (
                  <button
                    type="button"
                    onClick={() => setIndex((i) => Math.max(0, i - 1))}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-2)] px-2.5 py-1.5 text-xs font-medium hover:border-[#3B3BF5]"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" /> Back
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  if (index >= steps.length - 1) finish();
                  else setIndex((i) => i + 1);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0A08AB] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#0000C4]"
              >
                {index >= steps.length - 1 ? (
                  <>
                    <Check className="h-3.5 w-3.5" /> Done
                  </>
                ) : (
                  <>
                    Next <ArrowRight className="h-3.5 w-3.5" />
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
