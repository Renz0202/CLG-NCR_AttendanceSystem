import { NextResponse } from "next/server";
import { ADMIN_EMAIL } from "../../../../lib/auth";
import { consumeRateLimit, getAuthUser, issueActionToken, saveAuthUser, deleteActionToken } from "../../../../lib/auth-store";
import { isEmailDeliveryConfigured, sendPasswordActionEmail } from "../../../../lib/auth-email";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = await request.json() as { email?: string };
    const email = body.email?.trim().toLowerCase() || "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ ok: false, error: "Enter a valid email address." }, { status: 400 });
    }
    if (!await consumeRateLimit(email, "password-email", 3, 60 * 60 * 1000)) {
      return NextResponse.json({ ok: false, error: "Too many requests. Wait an hour before requesting another email." }, { status: 429 });
    }
    if (!process.env.CLG_AUTH_SECRET || !isEmailDeliveryConfigured()) {
      return NextResponse.json({ ok: false, error: "Email security is not configured yet. The system owner must add SMTP settings and CLG_AUTH_SECRET to the app environment." }, { status: 503 });
    }

    let account = await getAuthUser(email);
    if (!account && email === ADMIN_EMAIL) {
      account = await saveAuthUser({ email, name: "CLG-NCR Attendance", role: "Superadmin" });
    }
    if (account && account.role !== "Church Member" && account.status === "Active") {
      const purpose = account.passwordHash && account.emailVerified ? "reset" : "activate";
      const token = await issueActionToken(email, purpose);
      try {
        await sendPasswordActionEmail(email, token, purpose);
      } catch {
        await deleteActionToken(token);
        return NextResponse.json({ ok: false, error: "The email could not be sent. Check the SMTP settings in .env.local." }, { status: 502 });
      }
    }

    return NextResponse.json({ ok: true, message: "If this email has an active attendance account, a verification or password reset link has been sent." });
  } catch {
    return NextResponse.json({ ok: false, error: "The request could not be completed. Check the Turso database configuration." }, { status: 503 });
  }
}
