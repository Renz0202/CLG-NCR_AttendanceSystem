import { NextResponse } from "next/server";
import { appendAttendee, deleteUserInformationRecord, listUserInformationRecords, updateUserInformationRecord } from "../../../../../lib/google-sheets";
import { isAccountRole, type AccountRole } from "../../../../../lib/auth";
import { deleteAuthUser, getAuthUser, saveAuthUser } from "../../../../../lib/auth-store";

export const runtime = "nodejs";

const validDepartments = ["Adult", "Youth", "Young Professional", "Kids"];
const validAdultGroups = ["Mens", "Womens"];
const usheringMinistry = "Ushering Ministry";

type UserDraft = {
  firstName?: string; lastName?: string; middleInitial?: string; email?: string; role?: string;
  age?: string; address?: string; localArea?: string; department?: string; adultGroup?: string; cellGroup?: string; ministry?: string; cellGroupRole?: string;
};

async function findUser(id: string) {
  const rowMatch = /^row-(\d+)$/.exec(id);
  const accountEmail = id.startsWith("account-") ? id.slice("account-".length).toLowerCase() : "";
  const records = await listUserInformationRecords();
  const sheetRecord = rowMatch ? records.find((record) => record.rowNumber === Number(rowMatch[1])) : accountEmail ? records.find((record) => record.email === accountEmail) : undefined;
  const email = accountEmail || sheetRecord?.email || "";
  const authUser = email ? await getAuthUser(email) : null;
  return { sheetRecord, authUser, email: authUser?.email || email };
}

function toSheetValues(input: Required<Pick<UserDraft, "role" | "lastName" | "firstName" | "middleInitial" | "email" | "age" | "address" | "localArea" | "department" | "adultGroup" | "cellGroup" | "ministry" | "cellGroupRole">>) {
  return [input.role, input.lastName, input.firstName, input.middleInitial, input.email, input.age, input.address, input.localArea, input.department, input.cellGroupRole === "N/A" ? "" : input.cellGroup, input.ministry, input.cellGroupRole, input.adultGroup];
}

export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  const editorRole = request.headers.get("x-clg-account-role");
  if (editorRole !== "Superadmin" && editorRole !== "Ushering Head") {
    return NextResponse.json({ ok: false, error: "Your account cannot edit users." }, { status: 403 });
  }

  try {
    const { sheetRecord, authUser, email: existingEmail } = await findUser(params.id);
    if (!sheetRecord && !authUser) return NextResponse.json({ ok: false, error: "User not found." }, { status: 404 });
    const existingRole = authUser?.role || sheetRecord?.role || "Church Member";
    const protectedAdminEmail = (process.env.CLG_ADMIN_EMAIL || "clgncrattendance.2026@gmail.com").trim().toLowerCase();
    if (existingRole === "Superadmin" || existingEmail.toLowerCase() === protectedAdminEmail) {
      return NextResponse.json({ ok: false, error: "Superadmin accounts are protected from changes." }, { status: 403 });
    }
    const body = await request.json() as UserDraft;
    const firstName = body.firstName?.trim() || "";
    const lastName = body.lastName?.trim() || "";
    const middleInitial = body.middleInitial?.trim().replace(/\.$/, "") || "";
    const submittedEmail = body.email?.trim().toLowerCase() || "";
    const email = authUser ? existingEmail : submittedEmail;
    const roleText = body.role?.trim() || "";
    const role = isAccountRole(roleText) ? roleText : null;
    const age = body.age?.trim() || "";
    const address = body.address?.trim() || "";
    const localArea = body.localArea?.trim() || "";
    const department = body.department?.trim() || "";
    const adultGroup = body.adultGroup?.trim() || "";
    const cellGroup = body.cellGroup?.trim() || "";
    const ministry = role && ["Ushering Head", "Usherette"].includes(role) ? usheringMinistry : body.ministry?.trim() || "";
    let cellGroupRole = body.cellGroupRole?.trim() || "N/A";
    if (cellGroupRole === "Cellgroup Member" && (!cellGroup || cellGroup.toLowerCase() === "n/a")) cellGroupRole = "N/A";

    if (!firstName || !lastName || !role) return NextResponse.json({ ok: false, error: "Enter a first name, last name, and valid role." }, { status: 400 });
    if (role === "Superadmin") return NextResponse.json({ ok: false, error: "Superadmin is reserved for the existing protected account." }, { status: 403 });
    if (authUser && authUser.role !== "Church Member" && !["Superadmin", "Ushering Head", "Usherette"].includes(role)) {
      return NextResponse.json({ ok: false, error: "A sign-in account must keep a system access role." }, { status: 400 });
    }
    if ((!authUser || authUser.role === "Church Member") && role !== (sheetRecord?.role || authUser?.role || "Church Member")) {
      return NextResponse.json({ ok: false, error: "Change access by creating a system account; this record has no system access." }, { status: 400 });
    }
    if (editorRole === "Ushering Head" && (!["Church Member", "Usherette"].includes(existingRole) || role !== existingRole)) {
      return NextResponse.json({ ok: false, error: "Ushering Head can edit Usherette and Church Member records only." }, { status: 403 });
    }

    const numericAge = Number(age);
    if (!localArea || (age && (!Number.isInteger(numericAge) || numericAge < 1 || numericAge > 120)) || (department && !validDepartments.includes(department)) || (adultGroup && (department !== "Adult" || !validAdultGroups.includes(adultGroup))) || !["Cellgroup Leader", "Cellgroup Member", "N/A"].includes(cellGroupRole)) {
      return NextResponse.json({ ok: false, error: "Enter a local area. Check optional age, department, adult group, and cell group role values." }, { status: 400 });
    }

    if (role === "Church Member") {
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ ok: false, error: "Enter a valid email address." }, { status: 400 });
      if (email && email !== existingEmail) {
        const duplicate = await getAuthUser(email) || (await listUserInformationRecords()).some((record) => record.email === email);
        if (duplicate) return NextResponse.json({ ok: false, error: "A user with this email already exists." }, { status: 409 });
      }
    } else if (!email || email !== existingEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ ok: false, error: "A system account must keep its verified email address." }, { status: 400 });
    }

    const normalizedInput = { role, lastName, firstName, middleInitial, email, age, address, localArea, department, adultGroup, cellGroup, ministry, cellGroupRole };
    if (authUser && authUser.role !== "Church Member") {
      await saveAuthUser({ email: existingEmail, name: [firstName, middleInitial ? `${middleInitial}.` : "", lastName].filter(Boolean).join(" "), role: role as AccountRole, status: authUser.status });
    }

    try {
      if (sheetRecord) await updateUserInformationRecord(sheetRecord.rowNumber, toSheetValues(normalizedInput));
      else await appendAttendee(toSheetValues(normalizedInput));
    } catch (error) {
      if (authUser && authUser.role !== "Church Member") await saveAuthUser({ email: existingEmail, name: authUser.name, role: authUser.role, status: authUser.status });
      throw error;
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to update the user.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function DELETE(request: Request, { params }: { params: { id: string } }) {
  const editorRole = request.headers.get("x-clg-account-role");
  const editorEmail = (request.headers.get("x-clg-account-email") || "").trim().toLowerCase();
  if (editorRole !== "Superadmin" && editorRole !== "Ushering Head") {
    return NextResponse.json({ ok: false, error: "Your account cannot delete users." }, { status: 403 });
  }

  try {
    const { sheetRecord, authUser, email } = await findUser(params.id);
    if (!sheetRecord && !authUser) return NextResponse.json({ ok: false, error: "User not found." }, { status: 404 });
    const role = authUser?.role || sheetRecord?.role;
    if (role === "Superadmin") return NextResponse.json({ ok: false, error: "Superadmin accounts cannot be deleted." }, { status: 403 });
    if (email && email === editorEmail) return NextResponse.json({ ok: false, error: "You cannot delete your own account." }, { status: 403 });
    if (email && email === (process.env.CLG_ADMIN_EMAIL || "clgncrattendance.2026@gmail.com").trim().toLowerCase()) {
      return NextResponse.json({ ok: false, error: "The system administrator account is reserved." }, { status: 403 });
    }
    if (editorRole === "Ushering Head" && role !== "Church Member" && role !== "Usherette") {
      return NextResponse.json({ ok: false, error: "Ushering Head can delete Usherette and Church Member records only." }, { status: 403 });
    }

    if (sheetRecord) await deleteUserInformationRecord(sheetRecord.rowNumber);
    if (authUser) await deleteAuthUser(authUser.email);
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to delete the user.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
