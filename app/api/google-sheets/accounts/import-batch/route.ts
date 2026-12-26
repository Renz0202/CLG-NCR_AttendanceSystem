import { NextResponse } from "next/server";
import { getVerifiedAccountRole } from "../../../../../lib/account-authorization";
import { isProtectedAdminEmail } from "../../../../../lib/auth";
import { createAuthUser, deleteActionToken, issueActionToken, listAuthUsers } from "../../../../../lib/auth-store";
import { isEmailDeliveryConfigured, sendPasswordActionEmail } from "../../../../../lib/auth-email";
import { normalizeDepartment } from "../../../../../lib/departments";
import { appendAttendees, listUserInformationRecords } from "../../../../../lib/google-sheets";
import { findImportDuplicateMatches } from "../../../../../lib/user-import-duplicates";

export const runtime = "nodejs";
export const maxDuration = 60;

const allowedRoles = ["Ushering Head", "Ushering Assistant Head", "Usherette", "Church Member"];
const fields = ["role", "firstName", "lastName", "middleInitial", "email", "age", "address", "localArea", "department", "adultGroup", "cellGroup", "cellGroupRole", "ministry", "contactNumber", "invitedBy"] as const;
type ImportUser = Record<(typeof fields)[number], string> & { isFirstTimer: boolean };

function prepareUser(value: unknown, actor: string): { user?: ImportUser; error?: string } {
  if (!value || typeof value !== "object") return { error: "Invalid user data." };
  const raw = value as Record<string, unknown>;
  if (fields.some((field) => raw[field] !== undefined && (typeof raw[field] !== "string" || (raw[field] as string).length > 1000))) return { error: "Invalid or oversized field." };
  const user = { isFirstTimer: raw.isFirstTimer === true } as ImportUser;
  for (const field of fields) user[field] = String(raw[field] || "").trim();
  user.email = user.email.toLowerCase();
  user.middleInitial = user.middleInitial.replace(/\.$/, "");
  if (!allowedRoles.includes(user.role) || (actor === "Ushering Head" && !["Ushering Assistant Head", "Usherette", "Church Member"].includes(user.role)) || (actor === "Ushering Assistant Head" && user.role !== "Church Member")) return { error: "Your role cannot import this user role." };
  if (!user.firstName || !user.lastName) return { error: "First and last names are required." };
  if ((user.email || user.role !== "Church Member") && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user.email)) return { error: "A valid email is required for system accounts." };
  if (isProtectedAdminEmail(user.email)) return { error: "The permanent administrator email is reserved." };
  const age = Number(user.age);
  if (user.age && (!Number.isInteger(age) || age < 1 || age > 120)) return { error: "Age must be between 1 and 120." };
  const department = normalizeDepartment(user.department);
  if (user.department && !department) return { error: "Invalid department." };
  user.department = department;
  if (user.adultGroup && (department !== "Adult" || !["Mens", "Womens"].includes(user.adultGroup))) return { error: "Invalid adult group." };
  user.cellGroupRole ||= "N/A";
  if (!["Cellgroup Leader", "Cellgroup Member", "N/A"].includes(user.cellGroupRole)) return { error: "Invalid cell group role." };
  if (user.cellGroupRole === "Cellgroup Member" && user.cellGroup.toLowerCase() === "n/a") user.cellGroupRole = "N/A";
  if (user.cellGroupRole === "Cellgroup Leader") user.cellGroup = [user.firstName, user.middleInitial ? `${user.middleInitial}.` : "", user.lastName].filter(Boolean).join(" ");
  if (user.cellGroupRole === "N/A") user.cellGroup = "";
  if (user.role !== "Church Member") user.ministry = "Ushering Ministry";
  if (user.contactNumber.length > 32 || (user.isFirstTimer && !user.invitedBy) || user.invitedBy.length > 120) return { error: "Check the contact number and inviter." };
  if (!user.isFirstTimer) user.invitedBy = "";
  return { user };
}

export async function POST(request: Request) {
  const actor = await getVerifiedAccountRole(request.headers);
  if (!actor || !["Superadmin", "Ushering Head", "Ushering Assistant Head"].includes(actor)) return NextResponse.json({ error: "Your account cannot import users." }, { status: 403 });
  try {
    const body = await request.json() as { users?: unknown };
    if (!Array.isArray(body.users) || !body.users.length || body.users.length > 50) return NextResponse.json({ error: "Provide 1 to 50 users per batch." }, { status: 400 });
    const [records, accounts] = await Promise.all([listUserInformationRecords(true), listAuthUsers()]);
    const existing = [...records, ...accounts.map(({ email }) => ({ firstName: "", lastName: "", email }))];
    const prepared = body.users.map((value) => prepareUser(value, actor));
    const candidates = prepared.flatMap((item, index) => item.user ? [{ user: item.user, index }] : []);
    const matches = findImportDuplicateMatches(candidates.map(({ user }) => user), existing);
    const outcomes: { imported: boolean; error?: string }[] = prepared.map((item) => ({ imported: false, error: item.error }));
    const ready: typeof candidates = [];
    for (const [position, candidate] of candidates.entries()) {
      const { user, index } = candidate;
      if (matches[position].email || matches[position].name) { outcomes[index].error = "Duplicate name or email."; continue; }
      if (user.role !== "Church Member") {
        if (!process.env.CLG_AUTH_SECRET || !isEmailDeliveryConfigured()) { outcomes[index].error = "Account email delivery is not configured."; continue; }
        try {
          await createAuthUser({ email: user.email, name: [user.firstName, user.middleInitial ? `${user.middleInitial}.` : "", user.lastName].filter(Boolean).join(" "), role: user.role as "Ushering Head" | "Ushering Assistant Head" | "Usherette" });
        } catch { outcomes[index].error = "Could not create the sign-in account."; continue; }
      }
      ready.push(candidate);
    }
    if (ready.length) {
      try {
        await appendAttendees(ready.map(({ user: u }) => [u.role, u.lastName, u.firstName, u.middleInitial, u.email, u.age, u.address, u.localArea, u.department, u.cellGroup, u.ministry, u.cellGroupRole, u.adultGroup, u.contactNumber, u.isFirstTimer ? "Yes" : "No", u.invitedBy]));
      } catch {
        return NextResponse.json({ error: "The sheet write could not be confirmed. Pending sign-in accounts may appear in Manage Users. Check them and re-upload to verify duplicates before retrying.", uncertain: true }, { status: 500 });
      }
      for (const { index } of ready) outcomes[index] = { imported: true };
      // Keep email delivery concurrency low for SMTP providers.
      const accountsToActivate = ready.filter(({ user }) => user.role !== "Church Member");
      for (let start = 0; start < accountsToActivate.length; start += 3) {
        await Promise.all(accountsToActivate.slice(start, start + 3).map(async ({ user, index }) => {
          let token = "";
          try { token = await issueActionToken(user.email, "activate"); await sendPasswordActionEmail(user.email, token, "activate"); }
          catch { if (token) await deleteActionToken(token).catch(() => undefined); outcomes[index].error = "Added, but activation email could not be sent. Resend verification from Manage Users."; }
        }));
      }
    }
    return NextResponse.json({ outcomes });
  } catch {
    return NextResponse.json({ error: "Batch import could not be completed. Check the connection and re-upload to verify duplicates." }, { status: 500 });
  }
}
