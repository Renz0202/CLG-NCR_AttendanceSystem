import { NextRequest, NextResponse } from "next/server";
import { isSettingsAdmin, SESSION_COOKIE_NAME, verifySessionToken } from "../../../../lib/auth";
import { getAuthUser } from "../../../../lib/auth-store";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const payload = await verifySessionToken(request.cookies.get(SESSION_COOKIE_NAME)?.value, process.env.CLG_AUTH_SECRET);
  if (!payload || payload.role === "Church Member") return NextResponse.json({ ok: false }, { status: 401 });
  const user = await getAuthUser(payload.email);
  if (!user || user.role !== payload.role || user.status !== "Active" || !user.emailVerified) {
    const response = NextResponse.json({ ok: false }, { status: 401 });
    response.cookies.delete(SESSION_COOKIE_NAME);
    return response;
  }
  return NextResponse.json({ ok: true, email: payload.email, role: payload.role, canManageSettings: isSettingsAdmin(payload.email, payload.role) });
}
