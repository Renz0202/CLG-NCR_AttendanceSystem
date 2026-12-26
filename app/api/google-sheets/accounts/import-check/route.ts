import { NextResponse } from "next/server";
import { getVerifiedAccountRole } from "../../../../../lib/account-authorization";
import { listAuthUsers } from "../../../../../lib/auth-store";
import { listUserInformationRecords } from "../../../../../lib/google-sheets";
import { findImportDuplicateMatches, type ImportIdentity } from "../../../../../lib/user-import-duplicates";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const role = await getVerifiedAccountRole(request.headers);
  if (!role) return NextResponse.json({ ok: false, error: "Your session is no longer active. Sign in again." }, { status: 401 });
  if (!["Superadmin", "Ushering Head", "Ushering Assistant Head"].includes(role)) {
    return NextResponse.json({ ok: false, error: "Your account cannot import users." }, { status: 403 });
  }

  try {
    const body = await request.json() as { users?: unknown };
    if (!Array.isArray(body.users) || body.users.length > 200 || !body.users.every((user: unknown) => {
      if (!user || typeof user !== "object") return false;
      const item = user as Record<string, unknown>;
      return [item.firstName, item.lastName, item.email].every((value) => typeof value === "string" && value.length <= 256);
    })) {
      return NextResponse.json({ ok: false, error: "Provide up to 200 valid user rows." }, { status: 400 });
    }
    const [records, accounts] = await Promise.all([listUserInformationRecords(true), listAuthUsers()]);
    const existing: ImportIdentity[] = [
      ...records,
      ...accounts.map((account) => ({ firstName: "", lastName: "", email: account.email }))
    ];
    return NextResponse.json({ ok: true, matches: findImportDuplicateMatches(body.users as ImportIdentity[], existing) });
  } catch (error) {
    return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : "Unable to check for duplicate users." }, { status: 500 });
  }
}
