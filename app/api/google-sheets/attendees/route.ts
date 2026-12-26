import { NextResponse } from "next/server";
import { appendAttendee, listUserInformationRecords, readAttendeesSheet, readUserAccounts } from "../../../../lib/google-sheets";
import { findImportDuplicateMatches } from "../../../../lib/user-import-duplicates";
import { getAuthUser } from "../../../../lib/auth-store";
import { getVerifiedAccountRole } from "../../../../lib/account-authorization";
import { DEPARTMENT_OPTIONS, normalizeDepartment } from "../../../../lib/departments";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const accountRole = await getVerifiedAccountRole(request.headers);
  if (!accountRole) return NextResponse.json({ ok: false, error: "Your session is no longer active. Sign in again." }, { status: 401 });
  try {
    const result = await readAttendeesSheet();
    const sourceHeaders = result.rows[0] || [];
    const index = (name: string) => sourceHeaders.findIndex((cell) => cell.trim().toLowerCase() === name.toLowerCase());
    const lastName = index("Last Name");
    const firstName = index("First Name");
    const middleInitial = index("Middle Initial");
    const department = index("Department");
    const cellGroupName = index("Cell Leader Name") >= 0 ? index("Cell Leader Name") : index("Cell Group Name") >= 0 ? index("Cell Group Name") : index("Cell Group");
    const cellGroupRole = index("Cell Group Role");
    if (accountRole === "Usherette" || accountRole === "Ushering Head" || accountRole === "Ushering Assistant Head") {
      const localArea = index("Local Area");
      const adultGroup = index("Adult Group");
      const headers = ["Role", "Last Name", "First Name", "Middle Initial", "Email", "Age", "Address", "Local Area", "Department", "Cell Leader Name", "Ministry", "Cell Group Role", "Adult Group"];
      const rows = result.rows.slice(1).map((row) => [
        "",
        row[lastName] || "",
        row[firstName] || "",
        row[middleInitial] || "",
        "",
        "",
        "",
        row[localArea] || "",
        normalizeDepartment(row[department] || "") || row[department] || "",
        row[cellGroupName] || "",
        "",
        row[cellGroupRole] || "",
        row[adultGroup] || ""
      ]);
      return NextResponse.json({ ok: true, rows: [headers, ...rows] }, { headers: { "Cache-Control": "no-store" } });
    }
    const rows = result.rows.map((row, rowIndex) => {
      if (rowIndex === 0 || department < 0) return row;
      const normalized = normalizeDepartment(row[department] || "");
      if (!normalized) return row;
      const normalizedRow = [...row];
      normalizedRow[department] = normalized;
      return normalizedRow;
    });
    return NextResponse.json({ ok: true, rows }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to load attendees from Google Sheets.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const creatorRole = await getVerifiedAccountRole(request.headers);
  if (!creatorRole) return NextResponse.json({ ok: false, error: "Your session is no longer active. Sign in again." }, { status: 401 });
  if (creatorRole !== "Superadmin" && creatorRole !== "Ushering Head") {
    return NextResponse.json({ ok: false, error: "Your account cannot assign user roles." }, { status: 403 });
  }
  try {
    const body = await request.json() as { role?: string; lastName?: string; firstName?: string; middleInitial?: string; email?: string; age?: string; address?: string; localArea?: string; department?: string; adultGroup?: string; cellGroup?: string; cellGroupRole?: string; ministry?: string };
    const role = body.role?.trim() || "";
    if (creatorRole === "Ushering Head" && role !== "Usherette") return NextResponse.json({ ok: false, error: "Ushering Head can create Usherette records through this endpoint only." }, { status: 403 });
    const firstName = body.firstName?.trim() || "";
    const lastName = body.lastName?.trim() || "";
    const age = body.age?.trim() || "";
    const address = body.address?.trim() || "";
    const localArea = body.localArea?.trim() || "";
    const rawDepartment = body.department?.trim() || "";
    const department = normalizeDepartment(rawDepartment) || rawDepartment;
    const adultGroup = body.adultGroup?.trim() || "";
    const middleInitial = typeof body.middleInitial === "string" ? body.middleInitial.trim() : "";
    let cellGroup = body.cellGroup?.trim() || "";
    let cellGroupRole = body.cellGroupRole?.trim() || "N/A";
    const ministry = role === "Ushering Head" || role === "Usherette" ? "Ushering Ministry" : body.ministry?.trim() || "";
    if (cellGroupRole === "Cellgroup Member" && cellGroup.toLowerCase() === "n/a") cellGroupRole = "N/A";
    if (cellGroupRole === "Cellgroup Leader") cellGroup = [firstName, middleInitial.replace(/\.$/, ""), lastName].filter(Boolean).join(" ");
    if (cellGroupRole === "N/A") cellGroup = "";
    if (!firstName || !lastName) return NextResponse.json({ ok: false, error: "First name and last name are required." }, { status: 400 });
    if (!["Cellgroup Leader", "Cellgroup Member", "N/A"].includes(cellGroupRole)) return NextResponse.json({ ok: false, error: "Choose a valid cell group role." }, { status: 400 });
    const roles = ["Ushering Head", "Usherette", "Church Member"];
    if (!roles.includes(role)) return NextResponse.json({ ok: false, error: "Choose a valid user role." }, { status: 400 });
    const numericAge = Number(age);
    if (age && (!Number.isInteger(numericAge) || numericAge < 1 || numericAge > 120)) return NextResponse.json({ ok: false, error: "Age must be between 1 and 120 when provided." }, { status: 400 });
    if (department && !DEPARTMENT_OPTIONS.some((option) => option === department)) return NextResponse.json({ ok: false, error: "Choose a valid department." }, { status: 400 });
    if (adultGroup && (!['Mens', 'Womens'].includes(adultGroup) || department !== "Adult")) return NextResponse.json({ ok: false, error: "Adult group must be Mens or Womens and can only be set for the Adult department." }, { status: 400 });
    const email = typeof body.email === "string" ? body.email.trim() : "";
    if (role !== "Church Member" && !email) return NextResponse.json({ ok: false, error: "Email is required for accounts with system access." }, { status: 400 });
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ ok: false, error: "Enter a valid email address." }, { status: 400 });
    const [duplicate] = findImportDuplicateMatches([{ firstName, lastName, email }], await listUserInformationRecords(true));
    if (duplicate.email || duplicate.name) return NextResponse.json({ ok: false, error: "A user with this email or first and last name already exists. The record was not saved." }, { status: 409 });
    if (email && await getAuthUser(email)) return NextResponse.json({ ok: false, error: "A user with this email already exists. The record was not saved." }, { status: 409 });
    if (role !== "Church Member" && email) {
      const { users } = await readUserAccounts();
      if (users.some((user) => user.email === email.toLowerCase())) return NextResponse.json({ ok: false, error: "An account with this email already exists." }, { status: 409 });
    }
    await appendAttendee([role, lastName, firstName, middleInitial, email, age, address, localArea, department, cellGroup, ministry, cellGroupRole, adultGroup, "", "No", ""]);
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to save attendee to Google Sheets.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
