import { NextResponse } from "next/server";
import { ACCOUNT_ROLES, type AccountRole } from "../../../../lib/auth";
import { getVerifiedAccountRole } from "../../../../lib/account-authorization";
import { readAttendeesSheet } from "../../../../lib/google-sheets";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const accountRole = await getVerifiedAccountRole(request.headers);
  if (!accountRole) {
    return NextResponse.json({ ok: false, error: "Your session is no longer active. Sign in again." }, { status: 401 });
  }

  try {
    const result = await readAttendeesSheet();
    const rows = result.rows || [];
    const normalizeHeader = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ");
    const headers = (rows[0] || []).map(normalizeHeader);
    const roleIndex = headers.indexOf("role");
    const firstNameIndex = headers.findIndex((header) => header === "first name" || header === "firstname");
    const lastNameIndex = headers.findIndex((header) => header === "last name" || header === "lastname");
    const counts = Object.fromEntries(ACCOUNT_ROLES.map((role) => [role, 0])) as Record<AccountRole, number>;

    rows.slice(1).forEach((row) => {
      const hasNameColumns = firstNameIndex >= 0 || lastNameIndex >= 0;
      const hasName = hasNameColumns
        ? Boolean((firstNameIndex >= 0 ? row[firstNameIndex] : "")?.trim() || (lastNameIndex >= 0 ? row[lastNameIndex] : "")?.trim())
        : row.some((cell) => cell.trim());
      if (!hasName) return;

      const rawRole = roleIndex >= 0 ? row[roleIndex]?.trim().toLowerCase() : "";
      const role = ACCOUNT_ROLES.find((option) => option.toLowerCase() === rawRole) || "Church Member";
      counts[role] += 1;
    });

    return NextResponse.json({ ok: true, counts, total: Object.values(counts).reduce((sum, count) => sum + count, 0) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to load member role totals from Google Sheets.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
