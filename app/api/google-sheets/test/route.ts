import { NextResponse } from "next/server";
import { readAttendanceSheet } from "../../../../lib/google-sheets";
import { getVerifiedAccountRole } from "../../../../lib/account-authorization";
import { isSettingsAdmin } from "../../../../lib/auth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const role = await getVerifiedAccountRole(request.headers);
  const email = request.headers.get("x-clg-account-email") || "";
  if (!role || !isSettingsAdmin(email, role)) return NextResponse.json({ ok: false, error: "Only the configured Superadmin can test the connection." }, { status: role ? 403 : 401 });
  try {
    const result = await readAttendanceSheet();
    return NextResponse.json({ ok: true, rowCount: Math.max(0, result.rows.length - 1) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to connect to Google Sheets.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
