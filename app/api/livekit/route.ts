import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { AccessToken } from "livekit-server-sdk";
import { type NextRequest, NextResponse } from "next/server";

type Role = "admin" | "listener";

const ROOM_CODE_PATTERN = /^\d{7}$/;

function isAuthorizedAdmin(supplied: string | null, expected: string): boolean {
  if (!supplied) return false;
  const a = createHash("sha256").update(supplied).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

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

  // Only the passcode holder may mint a token with publish permissions.
  if (role === "admin") {
    const expectedPasscode = process.env.ADMIN_PASSCODE;
    const suppliedPasscode =
      typeof payload.passcode === "string"
        ? payload.passcode
        : request.headers.get("x-admin-passcode");

    if (!expectedPasscode || !isAuthorizedAdmin(suppliedPasscode, expectedPasscode)) {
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
    passcode: params.get("passcode") ?? undefined,
  });
}
