export type Quality = "low" | "standard" | "high";
export type Visibility = "public" | "private";

export const QUALITY_PRESETS: Record<
  Quality,
  { label: string; kbps: number; maxBitrate: number; description: string }
> = {
  low: {
    label: "Low",
    kbps: 32,
    maxBitrate: 32_000,
    description: "32 kbps · voice optimized",
  },
  standard: {
    label: "Standard",
    kbps: 64,
    maxBitrate: 64_000,
    description: "64 kbps · balanced",
  },
  high: {
    label: "High",
    kbps: 128,
    maxBitrate: 128_000,
    description: "128 kbps · music / rich audio",
  },
};

export const PLAYBACK_SPEEDS = [0.75, 1, 1.25, 1.5, 2] as const;

export const EQ_BANDS = [
  { key: "eqLow", label: "Low", frequency: "250 Hz", type: "lowshelf" },
  { key: "eqMid", label: "Mid", frequency: "1 kHz · Q 1.0", type: "peaking" },
  { key: "eqHigh", label: "High", frequency: "4 kHz", type: "highshelf" },
] as const;

export const INPUT_CLASS =
  "w-full rounded-lg border border-[#2A302D] bg-[#121514] px-3 py-2.5 text-sm text-white placeholder-[#69726E] outline-none transition focus:border-[#3B3BF5] focus:ring-2 focus:ring-[#0A08AB]/40";

export const LABEL_CLASS = "mb-1.5 block text-xs font-medium uppercase tracking-wider text-[#A6AFAB]";

export const PRIMARY_BUTTON =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-[#0A08AB] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#0000C4] disabled:cursor-not-allowed disabled:opacity-50";

export const SECONDARY_BUTTON =
  "inline-flex items-center justify-center gap-2 rounded-lg border border-[#2A302D] bg-[#151918] px-3.5 py-2 text-sm font-medium text-white transition hover:border-[#3B3BF5] hover:bg-[#1B2020] disabled:cursor-not-allowed disabled:opacity-50";

export function toDatetimeLocalValue(timestamp: number): string {
  const d = new Date(timestamp);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatDateTime(timestamp: number): string {
  return new Date(timestamp).toLocaleString(undefined, {
    day: "2-digit",
    month: "short",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}
