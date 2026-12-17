import { NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, SESSION_MAX_AGE_SECONDS, isAccountRole, type AccountRole } from "../../../../lib/auth";
import { consumeRateLimit, getAuthUser, verifyPassword } from "../../../../lib/auth-store";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = await request.json() as { email?: string; password?: string };
    const email = body.email?.trim().toLowerCase() || "";
    const password = body.password || "";
    if (!email || !password) return NextResponse.json({ ok: false, error: "Enter your email and password." }, { status: 400 });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ ok: false, error: "Enter a valid email address." }, { status: 400 });
    if (!await consumeRateLimit(email, "login", 10, 15 * 60 * 1000)) {
      return NextResponse.json({ ok: false, error: "Too many sign-in attempts. Wait 15 minutes and try again." }, { status: 429 });
    }

    const account = await getAuthUser(email);
    if (!account || account.status !== "Active" || account.role === "Church Member" || !account.passwordHash || !account.emailVerified || !await verifyPassword(password, account.passwordHash)) {
      return NextResponse.json({ ok: false, error: "Email or password is incorrect, or the account has not been verified." }, { status: 401 });
    }
    if (!isAccountRole(account.role)) return NextResponse.json({ ok: false, error: "This account does not have a valid access role." }, { status: 403 });

    const secret = process.env.CLG_AUTH_SECRET;
    if (!secret) return NextResponse.json({ ok: false, error: "Sign-in is not configured. Set CLG_AUTH_SECRET in .env.local." }, { status: 503 });
    const { createSessionToken } = await import("../../../../lib/auth");
    const token = await createSessionToken(email, account.role as AccountRole, secret);
    const response = NextResponse.json({ ok: true, role: account.role });
    response.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      maxAge: SESSION_MAX_AGE_SECONDS,
      path: "/",
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production"
    });
    return response;
  } catch {
    return NextResponse.json({ ok: false, error: "Sign-in is not ready. Check the Turso database configuration." }, { status: 503 });
  }
}
