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
      const cellGroup = index("Cell Group");
      const cellGroupRole = index("Cell Group Role");
      const headers = ["Role", "Last Name", "First Name", "Middle Initial", "Email", "Age", "Address", "Local Area", "Department", "Cell Group", "Ministry", "Cell Group Role"];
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
        row[cellGroupRole] || ""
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
    const body = await request.json() as { role?: string; lastName?: string; firstName?: string; middleInitial?: string; email?: string; age?: string; address?: string; localArea?: string; department?: string; cellGroup?: string; cellGroupRole?: string; ministry?: string };
    const cellGroupRole = body.cellGroupRole?.trim() || "N/A";
    const requiredFields = [body.lastName, body.firstName, body.age, body.address, body.localArea, body.department, body.ministry];
    if (requiredFields.some((value) => typeof value !== "string" || !value.trim())) return NextResponse.json({ ok: false, error: "Complete all required personal information fields." }, { status: 400 });
    if (!["Cellgroup Leader", "Cellgroup Member", "N/A"].includes(cellGroupRole) || (cellGroupRole !== "N/A" && !body.cellGroup?.trim())) return NextResponse.json({ ok: false, error: "Choose a cell group status and enter the cell group name when applicable." }, { status: 400 });
    const roles = ["Ushering Head", "Usherette", "Church Member"];
    if (typeof body.role !== "string" || !roles.includes(body.role.trim())) return NextResponse.json({ ok: false, error: "Choose a valid user role." }, { status: 400 });
    const age = Number(body.age);
    if (!Number.isInteger(age) || age < 1 || age > 120) return NextResponse.json({ ok: false, error: "Age must be between 1 and 120." }, { status: 400 });
    const departments = ["Adult - Mens / Womens", "Youth", "Young Professional", "Kids"];
    if (!departments.includes(body.department!.trim())) return NextResponse.json({ ok: false, error: "Choose a valid department." }, { status: 400 });
    const middleInitial = typeof body.middleInitial === "string" ? body.middleInitial.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim() : "";
    if (body.role.trim() !== "Church Member" && !email) return NextResponse.json({ ok: false, error: "Email is required for accounts with system access." }, { status: 400 });
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ ok: false, error: "Enter a valid email address." }, { status: 400 });
    if (body.role.trim() !== "Church Member" && email) {
      const { users } = await readUserAccounts();
      if (users.some((user) => user.email === email.toLowerCase())) return NextResponse.json({ ok: false, error: "An account with this email already exists." }, { status: 409 });
    }
    await appendAttendee([body.role.trim(), body.lastName!.trim(), body.firstName!.trim(), middleInitial, email, body.age!.trim(), body.address!.trim(), body.localArea!.trim(), body.department!.trim(), cellGroupRole === "N/A" ? "" : body.cellGroup?.trim() || "", body.ministry!.trim(), cellGroupRole]);
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to save attendee to Google Sheets.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
