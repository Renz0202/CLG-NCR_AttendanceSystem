import { NextResponse } from "next/server";
import { ACCOUNT_ROLES, type AccountRole } from "../../../../lib/auth";
import { getVerifiedAccountRole } from "../../../../lib/account-authorization";
import { listUserInformationRecords } from "../../../../lib/google-sheets";
import { listAuthUsers } from "../../../../lib/auth-store";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const accountRole = await getVerifiedAccountRole(request.headers);
  if (!accountRole) {
    return NextResponse.json({ ok: false, error: "Your session is no longer active. Sign in again." }, { status: 401 });
  }

  try {
    const [authUsers, sheetUsers] = await Promise.all([listAuthUsers(), listUserInformationRecords()]);
    const viewerEmail = (request.headers.get("x-clg-account-email") || "").trim().toLowerCase();
    const authByEmail = new Map(authUsers.map((user) => [user.email.toLowerCase(), user]));
    const matchedEmails = new Set<string>();
    const counts = Object.fromEntries(ACCOUNT_ROLES.map((role) => [role, 0])) as Record<AccountRole, number>;

    sheetUsers.forEach((record) => {
      const authUser = record.email ? authByEmail.get(record.email.toLowerCase()) : undefined;
      if (authUser) matchedEmails.add(authUser.email.toLowerCase());
      counts[authUser?.role || record.role] += 1;
    });

    authUsers.forEach((user) => {
      if (!matchedEmails.has(user.email.toLowerCase())) counts[user.role] += 1;
    });

    if (accountRole === "Superadmin" && viewerEmail && !authByEmail.has(viewerEmail)) counts.Superadmin += 1;

    return NextResponse.json({ ok: true, counts, total: Object.values(counts).reduce((sum, count) => sum + count, 0) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to load member role totals from Google Sheets.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
