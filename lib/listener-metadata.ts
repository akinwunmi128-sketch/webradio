import { cacheLife } from "next/cache";

export type BroadcastMetadata = {
  title: string;
  description: string;
  status: "scheduled" | "queued" | "live" | "ended" | "expired";
  thumbnailUrl: string | null;
};

type ConvexQueryResult<T> = {
  status: "success" | "error";
  value?: T;
  errorMessage?: string;
};

async function convexQuery<T>(
  path: string,
  args: Record<string, unknown>,
): Promise<T | null> {
  const base = process.env.NEXT_PUBLIC_CONVEX_URL;
  if (!base) return null;

  try {
    const response = await fetch(`${base.replace(/\/$/, "")}/api/query`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path, args, format: "json" }),
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) return null;
    const data = (await response.json()) as ConvexQueryResult<T>;
    return data.status === "success" ? (data.value ?? null) : null;
  } catch {
    return null;
  }
}

/**
 * Resolve public Open Graph metadata for a shared broadcast link.
 * Cached briefly so admin thumbnail/title edits appear on share previews quickly.
 */
export async function getBroadcastMetadata(
  code: string,
): Promise<BroadcastMetadata | null> {
  "use cache";
  cacheLife("seconds");

  if (/^\d{7}$/.test(code)) {
    const broadcast = await convexQuery<{
      title: string;
      description: string;
      status: "scheduled" | "queued" | "live" | "ended" | "expired";
      thumbnailUrl?: string;
    }>("broadcasts:getByCode", { code });

    if (!broadcast) return null;

    const thumbnailUrl = broadcast.thumbnailUrl
      ? await convexQuery<string | null>("storage:getThumbnailUrl", { code })
      : null;

    return {
      title: broadcast.title,
      description: broadcast.description,
      status: broadcast.status,
      thumbnailUrl: thumbnailUrl ?? null,
    };
  }

  const stationData = await convexQuery<{
    station: { displayName: string; bio: string | null };
    broadcast: { title: string; description: string } | null;
  }>("stations:getStationPage", { slug: code.toLowerCase() });

  if (!stationData) return null;

  return {
    title: stationData.broadcast?.title || stationData.station.displayName,
    description:
      stationData.broadcast?.description ||
      stationData.station.bio ||
      `Listen to ${stationData.station.displayName} on WebRadio.`,
    status: stationData.broadcast ? "live" : "scheduled",
    thumbnailUrl: null,
  };
}
