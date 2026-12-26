import { randomUUID } from "node:crypto";
import { fetchQuery } from "convex/nextjs";
import { AccessToken } from "livekit-server-sdk";
import { type NextRequest, NextResponse } from "next/server";
import { api } from "@/convex/_generated/api";

type Role = "admin" | "listener";

const ROOM_CODE_PATTERN = /^\d{7}$/;

async function createToken(request: NextRequest, payload: Record<string, unknown>) {
  const room = typeof payload.room === "string" ? payload.room.trim() : "";
  const role = payload.role as Role;
  const requestedIdentity =
    typeof payload.identity === "string" ? payload.identity.trim() : "";

  if (!ROOM_CODE_PATTERN.test(room)) {
    return NextResponse.json(
      { error: "room must be a 7-digit broadcast code" },
      { status: 400 },
    );
  }

  if (role !== "admin" && role !== "listener") {
    return NextResponse.json(
      { error: "role must be 'admin' or 'listener'" },
      { status: 400 },
    );
  }

  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;
  const livekitUrl = process.env.NEXT_PUBLIC_LIVEKIT_URL;

  if (!apiKey || !apiSecret || !livekitUrl) {
    return NextResponse.json(
      { error: "LiveKit environment variables are not configured" },
      { status: 500 },
    );
  }

  // Only the authenticated owner of this broadcast may mint a token with publish permissions.
  if (role === "admin") {
    const authHeader = request.headers.get("authorization") ?? "";
    const authToken = authHeader.startsWith("Bearer ")
      ? authHeader.slice(7).trim()
      : "";

    if (!authToken) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    try {
      const isOwner = await fetchQuery(
        api.broadcasts.verifyOwner,
        { code: room },
        { token: authToken },
      );
      if (!isOwner) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    } catch {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  const identity = requestedIdentity || `${role}-${randomUUID()}`;
  const isAdmin = role === "admin";

  const token = new AccessToken(apiKey, apiSecret, {
    identity,
    name: isAdmin ? "Broadcaster" : requestedIdentity || "Listener",
    ttl: "7d",
  });

  token.addGrant({
    room,
    roomJoin: true,
    canPublish: isAdmin,
    canSubscribe: true,
    canPublishData: isAdmin,
  });

  return NextResponse.json(
    {
      token: await token.toJwt(),
      url: livekitUrl,
      room,
      role,
      identity,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  return createToken(request, body);
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  return createToken(request, {
    room: params.get("room") ?? undefined,
    role: params.get("role") ?? undefined,
    identity: params.get("identity") ?? undefined,
  });
}
