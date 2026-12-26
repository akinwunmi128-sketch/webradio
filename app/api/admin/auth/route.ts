import { createHash, timingSafeEqual } from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";

/** Verify the admin passcode using a timing-safe comparison. */
export async function POST(request: NextRequest) {
  const expected = process.env.ADMIN_PASSCODE;
  if (!expected) {
    return NextResponse.json(
      { error: "ADMIN_PASSCODE is not configured" },
      { status: 500 },
    );
  }

  let body: Record<string, unknown> = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const supplied =
    typeof body.passcode === "string"
      ? body.passcode
      : request.headers.get("x-admin-passcode");

  if (!supplied) {
    return NextResponse.json({ error: "Passcode required" }, { status: 401 });
  }

  const a = createHash("sha256").update(supplied).digest();
  const b = createHash("sha256").update(expected).digest();
  if (!timingSafeEqual(a, b)) {
    return NextResponse.json({ error: "Invalid passcode" }, { status: 401 });
  }

  return NextResponse.json(
    { ok: true },
    { headers: { "Cache-Control": "no-store" } },
  );
}
