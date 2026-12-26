import { NextResponse } from "next/server";
import { getVerifiedAccountRole } from "../../../../../../lib/account-authorization";
import { canResendVerification } from "../../../../../../lib/account-permissions";
import { consumeRateLimit, deleteActionToken, getAuthUser, issueActionToken } from "../../../../../../lib/auth-store";
import { isEmailDeliveryConfigured, sendPasswordActionEmail } from "../../../../../../lib/auth-email";
import { listUserInformationRecords } from "../../../../../../lib/google-sheets";

export const runtime = "nodejs";

export async function POST(request: Request, { params }: { params: { id: string } }) {
  const actor = await getVerifiedAccountRole(request.headers);
  if (!actor) return NextResponse.json({ ok: false, error: "Your session has expired. Sign in again." }, { status: 401 });
  if (actor !== "Superadmin") {
    return NextResponse.json({ ok: false, error: "Your account cannot resend verification." }, { status: 403 });
  }

  try {
    const row = /^row-(\d+)$/.exec(params.id);
    const accountEmail = params.id.startsWith("account-") ? params.id.slice(8).trim().toLowerCase() : "";
    const email = row ? (await listUserInformationRecords()).find((record) => record.rowNumber === Number(row[1]))?.email : accountEmail;
    const target = email ? await getAuthUser(email) : null;
    if (!target) return NextResponse.json({ ok: false, error: "No sign-in account was found for this user." }, { status: 404 });
    if (!canResendVerification(actor, target.role, request.headers.get("x-clg-account-email") || "")) return NextResponse.json({ ok: false, error: "Your account cannot resend verification for this role." }, { status: 403 });
    if (target.status !== "Active" || target.emailVerified) {
      return NextResponse.json({ ok: false, error: "This account does not need email verification." }, { status: 409 });
    }
    if (!process.env.CLG_AUTH_SECRET || !isEmailDeliveryConfigured()) {
      return NextResponse.json({ ok: false, error: "Email delivery is not configured. Check the server SMTP settings." }, { status: 503 });
    }
    if (!await consumeRateLimit(target.email, "password-email", 3, 60 * 60 * 1000)) {
      return NextResponse.json({ ok: false, error: "Too many verification emails. Try again in an hour." }, { status: 429 });
    }
    const token = await issueActionToken(target.email, "activate");
    try {
      await sendPasswordActionEmail(target.email, token, "activate");
    } catch {
      await deleteActionToken(token);
      return NextResponse.json({ ok: false, error: "The email could not be sent. Check the SMTP settings and try again." }, { status: 502 });
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false, error: "Verification could not be resent. Try again later." }, { status: 503 });
  }
}
