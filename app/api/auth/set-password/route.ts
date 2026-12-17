import { NextResponse } from "next/server";
import { setPasswordFromActionToken } from "../../../../lib/auth-store";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = await request.json() as { token?: string; password?: string };
    const token = body.token?.trim() || "";
    const password = body.password || "";
    if (!token) return NextResponse.json({ ok: false, error: "This email link is missing its token." }, { status: 400 });
    if (password.length < 12 || password.length > 256) return NextResponse.json({ ok: false, error: "Use a password between 12 and 256 characters." }, { status: 400 });
    if (!process.env.CLG_AUTH_SECRET) return NextResponse.json({ ok: false, error: "Sign-in is not configured. The system owner must set CLG_AUTH_SECRET in the app environment." }, { status: 503 });

    const result = await setPasswordFromActionToken(token, password);
    if (!result) return NextResponse.json({ ok: false, error: "This link has expired or was already used. Request a new email link." }, { status: 400 });
    return NextResponse.json({ ok: true, purpose: result.purpose, message: result.purpose === "activate" ? "Email verified and password set. You can now sign in." : "Password reset. You can now sign in with the new password." });
  } catch {
    return NextResponse.json({ ok: false, error: "The password could not be saved. Please request a new email link." }, { status: 503 });
  }
}
