import { fetchQuery } from "convex/nextjs";
import { NextResponse, type NextRequest } from "next/server";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

const STORAGE_ID_PATTERN = /^[A-Za-z0-9_-]{20,}$/;

type Range = { start: number; end: number };

function isAllowedRequest(request: NextRequest): boolean {
  // Browser <audio> element requests include Sec-Fetch-Dest: audio.
  if (request.headers.get("sec-fetch-dest") === "audio") return true;

  // Otherwise require a same-origin Referer (blocks pasting the URL in a fresh tab).
  const referer = request.headers.get("referer");
  if (!referer) return false;
  try {
    return new URL(referer).origin === request.nextUrl.origin;
  } catch {
    return false;
  }
}

function parseRange(header: string, size: number): Range | "invalid" | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || size <= 0) return "invalid";
  const [, startText, endText] = match;
  if (!startText && !endText) return "invalid";

  let start: number;
  let end: number;
  if (!startText) {
    const suffix = Number(endText);
    if (!Number.isFinite(suffix) || suffix <= 0) return "invalid";
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(startText);
    end = endText ? Number(endText) : size - 1;
    if (!Number.isFinite(start) || !Number.isFinite(end)) return "invalid";
    end = Math.min(end, size - 1);
    if (start > end || start >= size) return "invalid";
  }
  return { start, end };
}

function baseHeaders(contentType: string): Headers {
  return new Headers({
    "Content-Type": contentType,
    "Content-Disposition": "inline",
    "Cache-Control": "no-store, no-cache, must-revalidate, private",
    "X-Content-Type-Options": "nosniff",
    "Accept-Ranges": "bytes",
  });
}

/** Stream Off-Air Radio playlist audio through an internal proxy with Range support. */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ storageId: string }> },
) {
  if (!isAllowedRequest(request)) {
    return new NextResponse("Forbidden", { status: 403 });
  }

  const { storageId } = await params;
  if (!STORAGE_ID_PATTERN.test(storageId)) {
    return new NextResponse("Invalid track ID", { status: 400 });
  }

  const source = await fetchQuery(api.storage.getFallbackStreamSource, {
    storageId: storageId as Id<"_storage">,
  }).catch(() => null);

  if (!source) {
    return new NextResponse("Track not found", { status: 404 });
  }

  const headers = baseHeaders(source.contentType);
  const rangeHeader = request.headers.get("range");
  const range = rangeHeader ? parseRange(rangeHeader, source.size) : null;

  if (range === "invalid") {
    headers.set("Content-Range", `bytes */${source.size}`);
    return new NextResponse(null, { status: 416, headers });
  }

  try {
    const upstream = await fetch(source.url, {
      headers: range ? { Range: `bytes=${range.start}-${range.end}` } : {},
      cache: "no-store",
    });
    if (!upstream.ok && upstream.status !== 206) {
      return new NextResponse("Audio unavailable", { status: 502 });
    }

    // Convex CDN honours Range natively: forward the 206 response body and headers.
    const contentRange = upstream.headers.get("content-range");
    const contentLength = upstream.headers.get("content-length");
    if (upstream.status === 206 && contentRange) {
      headers.set("Content-Range", contentRange);
      if (contentLength) headers.set("Content-Length", contentLength);
      return new NextResponse(upstream.body, { status: 206, headers });
    }

    // Fallback: slice locally if the upstream ignored the Range header.
    const bytes = Buffer.from(await upstream.arrayBuffer());
    if (range) {
      const slice = bytes.subarray(range.start, range.end + 1);
      headers.set("Content-Range", `bytes ${range.start}-${range.end}/${source.size}`);
      headers.set("Content-Length", String(slice.byteLength));
      return new NextResponse(slice, { status: 206, headers });
    }

    headers.set("Content-Length", String(bytes.byteLength));
    return new NextResponse(bytes, { status: 200, headers });
  } catch {
    return new NextResponse("Audio stream failed", { status: 502 });
  }
}
