export const LISTENER_ID_KEY = "webradio_listener_id";
export const DISPLAY_NAME_KEY = "webradio_display_name";
export const QUALITY_PREF_KEY = "webradio_quality_pref";

/** One-time, stable listener ID stored in sessionStorage. */
export function getListenerId(): string {
  if (typeof window === "undefined") return "";
  try {
    const existing = sessionStorage.getItem(LISTENER_ID_KEY);
    if (existing) return existing;
    const id =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `listener-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    sessionStorage.setItem(LISTENER_ID_KEY, id);
    return id;
  } catch {
    return `listener-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }
}

export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(days)}:${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

export function formatDaysRemaining(ms: number): string {
  const days = Math.max(1, Math.ceil(ms / (24 * 60 * 60 * 1000)));
  return `Available for ${days} more ${days === 1 ? "day" : "days"}`;
}

export function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function formatTimeLabel(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Saved listener nickname, persisted across visits in localStorage. */
export function getSavedDisplayName(): string {
  if (typeof window === "undefined") return "";
  try {
    return localStorage.getItem(DISPLAY_NAME_KEY) ?? "";
  } catch {
    return "";
  }
}

export function saveDisplayName(name: string): void {
  try {
    if (name) localStorage.setItem(DISPLAY_NAME_KEY, name);
    else localStorage.removeItem(DISPLAY_NAME_KEY);
  } catch {
    // localStorage may be unavailable.
  }
}

/** Compact relative timestamp for community posts. */
export function formatRelativeTime(timestamp: number, now = Date.now()): string {
  const seconds = Math.max(0, Math.floor((now - timestamp) / 1000));
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(timestamp).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}
