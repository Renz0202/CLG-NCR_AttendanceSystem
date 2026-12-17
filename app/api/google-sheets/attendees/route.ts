import { NextResponse } from "next/server";
import { appendAttendee, readAttendeesSheet, readUserAccounts } from "../../../../lib/google-sheets";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const result = await readAttendeesSheet();
    const accountRole = request.headers.get("x-clg-account-role");
    if (accountRole === "Usherette" || accountRole === "Ushering Head") {
      const sourceHeaders = result.rows[0] || [];
      const index = (name: string) => sourceHeaders.findIndex((cell) => cell.trim().toLowerCase() === name.toLowerCase());
      const lastName = index("Last Name");
      const firstName = index("First Name");
      const middleInitial = index("Middle Initial");
      const department = index("Department");
      const localArea = index("Local Area");
      const adultGroup = index("Adult Group");
      const cellGroup = index("Cell Group");
      const cellGroupRole = index("Cell Group Role");
      const headers = ["Role", "Last Name", "First Name", "Middle Initial", "Email", "Age", "Address", "Local Area", "Department", "Cell Group", "Ministry", "Cell Group Role", "Adult Group"];
      const rows = result.rows.slice(1).map((row) => [
        "",
        row[lastName] || "",
        row[firstName] || "",
        row[middleInitial] || "",
        "",
        "",
        "",
        row[localArea] || "",
        row[department] || "",
        row[cellGroup] || "",
        "",
        row[cellGroupRole] || "",
        row[adultGroup] || ""
      ]);
      return NextResponse.json({ ok: true, spreadsheetId: result.spreadsheetId, range: result.range, rows: [headers, ...rows] });
    }
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to load attendees from Google Sheets.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json() as { role?: string; lastName?: string; firstName?: string; middleInitial?: string; email?: string; age?: string; address?: string; localArea?: string; department?: string; adultGroup?: string; cellGroup?: string; cellGroupRole?: string; ministry?: string };
    const role = body.role?.trim() || "";
    const firstName = body.firstName?.trim() || "";
    const lastName = body.lastName?.trim() || "";
    const age = body.age?.trim() || "";
    const address = body.address?.trim() || "";
    const localArea = body.localArea?.trim() || "";
    const department = body.department?.trim() || "";
    const adultGroup = body.adultGroup?.trim() || "";
    const cellGroup = body.cellGroup?.trim() || "";
    let cellGroupRole = body.cellGroupRole?.trim() || "N/A";
    const ministry = role === "Ushering Head" || role === "Usherette" ? "Ushering Ministry" : body.ministry?.trim() || "";
    if (cellGroupRole === "Cellgroup Member" && (!cellGroup || cellGroup.toLowerCase() === "n/a")) cellGroupRole = "N/A";
    if (!firstName || !lastName || !localArea) return NextResponse.json({ ok: false, error: "First name, last name, and local area are required." }, { status: 400 });
    if (!["Cellgroup Leader", "Cellgroup Member", "N/A"].includes(cellGroupRole)) return NextResponse.json({ ok: false, error: "Choose a valid cell group role." }, { status: 400 });
    const roles = ["Ushering Head", "Usherette", "Church Member"];
    if (!roles.includes(role)) return NextResponse.json({ ok: false, error: "Choose a valid user role." }, { status: 400 });
    const numericAge = Number(age);
    if (age && (!Number.isInteger(numericAge) || numericAge < 1 || numericAge > 120)) return NextResponse.json({ ok: false, error: "Age must be between 1 and 120 when provided." }, { status: 400 });
    const departments = ["Adult", "Youth", "Young Professional", "Kids"];
    if (department && !departments.includes(department)) return NextResponse.json({ ok: false, error: "Choose a valid department." }, { status: 400 });
    if (adultGroup && (!['Mens', 'Womens'].includes(adultGroup) || department !== "Adult")) return NextResponse.json({ ok: false, error: "Adult group must be Mens or Womens and can only be set for the Adult department." }, { status: 400 });
    const middleInitial = typeof body.middleInitial === "string" ? body.middleInitial.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim() : "";
    if (role !== "Church Member" && !email) return NextResponse.json({ ok: false, error: "Email is required for accounts with system access." }, { status: 400 });
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ ok: false, error: "Enter a valid email address." }, { status: 400 });
    if (role !== "Church Member" && email) {
      const { users } = await readUserAccounts();
      if (users.some((user) => user.email === email.toLowerCase())) return NextResponse.json({ ok: false, error: "An account with this email already exists." }, { status: 409 });
    }
    await appendAttendee([role, lastName, firstName, middleInitial, email, age, address, localArea, department, cellGroupRole === "N/A" ? "" : cellGroup, ministry, cellGroupRole, adultGroup]);
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to save attendee to Google Sheets.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
