import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "../../../../lib/auth";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const payload = await verifySessionToken(request.cookies.get(SESSION_COOKIE_NAME)?.value, process.env.CLG_AUTH_SECRET);
  if (!payload || payload.role === "Church Member") return NextResponse.json({ ok: false }, { status: 401 });
  return NextResponse.json({ ok: true, email: payload.email, role: payload.role });
}
