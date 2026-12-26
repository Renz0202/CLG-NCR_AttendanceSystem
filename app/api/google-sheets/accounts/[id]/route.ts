import { NextResponse } from "next/server";
import { appendAttendee, deleteUserInformationRecord, listUserInformationRecords, updateUserInformationRecord } from "../../../../../lib/google-sheets";
import { isAccountRole, type AccountRole } from "../../../../../lib/auth";
import { getVerifiedAccountRole } from "../../../../../lib/account-authorization";
import { deleteActionToken, deleteAuthUser, deleteAuthUserIfUnverified, getAuthUser, issueActionToken, saveAuthUser } from "../../../../../lib/auth-store";
import { isEmailDeliveryConfigured, sendPasswordActionEmail } from "../../../../../lib/auth-email";
import { DEPARTMENT_OPTIONS, normalizeDepartment } from "../../../../../lib/departments";
import { findImportDuplicateMatches } from "../../../../../lib/user-import-duplicates";

export const runtime = "nodejs";

const validDepartments: readonly string[] = DEPARTMENT_OPTIONS;
const validAdultGroups = ["Mens", "Womens"];
const usheringMinistry = "Ushering Ministry";

type UserDraft = {
  firstName?: string; lastName?: string; middleInitial?: string; email?: string; role?: string;
  age?: string; address?: string; localArea?: string; department?: string; adultGroup?: string; cellGroup?: string; ministry?: string; cellGroupRole?: string;
  contactNumber?: string; isFirstTimer?: boolean | string; invitedBy?: string;
  duplicateReview?: { nameConfirmed?: boolean };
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

function toSheetValues(input: Required<Pick<UserDraft, "role" | "lastName" | "firstName" | "middleInitial" | "email" | "age" | "address" | "localArea" | "department" | "adultGroup" | "cellGroup" | "ministry" | "cellGroupRole" | "contactNumber" | "isFirstTimer" | "invitedBy">>) {
  return [input.role, input.lastName, input.firstName, input.middleInitial, input.email, input.age, input.address, input.localArea, input.department, input.cellGroup, input.ministry, input.cellGroupRole, input.adultGroup, input.contactNumber, input.isFirstTimer ? "Yes" : "No", input.invitedBy];
}

export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  const editorRole = await getVerifiedAccountRole(request.headers);
  if (!editorRole) return NextResponse.json({ ok: false, error: "Your session is no longer active. Sign in again." }, { status: 401 });
  if (editorRole !== "Superadmin" && editorRole !== "Ushering Head" && editorRole !== "Ushering Assistant Head") {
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
    const rawDepartment = body.department?.trim() || "";
    const department = normalizeDepartment(rawDepartment) || rawDepartment;
    const adultGroup = body.adultGroup?.trim() || "";
    const contactNumber = body.contactNumber?.trim() ?? sheetRecord?.contactNumber ?? "";
    const isFirstTimer = body.isFirstTimer === undefined
      ? sheetRecord?.isFirstTimer ?? false
      : body.isFirstTimer === true || ["yes", "true", "1", "y"].includes(String(body.isFirstTimer).trim().toLowerCase());
    const invitedBy = isFirstTimer ? body.invitedBy?.trim() ?? sheetRecord?.invitedBy ?? "" : "";
    let cellGroup = body.cellGroup?.trim() || "";
    const ministry = role && ["Ushering Head", "Ushering Assistant Head", "Usherette"].includes(role) ? usheringMinistry : body.ministry?.trim() || "";
    let cellGroupRole = body.cellGroupRole?.trim() || "N/A";
    if (cellGroupRole === "Cellgroup Member" && cellGroup.toLowerCase() === "n/a") cellGroupRole = "N/A";
    if (cellGroupRole === "Cellgroup Leader") cellGroup = [firstName, middleInitial ? `${middleInitial.replace(/\.$/, "")}.` : "", lastName].filter(Boolean).join(" ");
    if (cellGroupRole === "N/A") cellGroup = "";

    if (!firstName || !lastName || !role) return NextResponse.json({ ok: false, error: "Enter a first name, last name, and valid role." }, { status: 400 });
    if (role === "Superadmin") return NextResponse.json({ ok: false, error: "Superadmin is reserved for the existing protected account." }, { status: 403 });
    const headAssignableRoles = ["Church Member", "Usherette", "Ushering Assistant Head"];
    if (editorRole === "Ushering Head" && (!headAssignableRoles.includes(existingRole) || !headAssignableRoles.includes(role))) {
      return NextResponse.json({ ok: false, error: "Ushering Head can manage Church Member, Usherette, and Ushering Assistant Head records only." }, { status: 403 });
    }
    if (editorRole === "Ushering Assistant Head" && (!["Church Member", "Usherette"].includes(existingRole) || role !== existingRole)) {
      return NextResponse.json({ ok: false, error: "Ushering Assistant Head can edit Church Member and Usherette information but cannot assign roles." }, { status: 403 });
    }

    const numericAge = Number(age);
    if ((age && (!Number.isInteger(numericAge) || numericAge < 1 || numericAge > 120)) || (department && !validDepartments.includes(department)) || (adultGroup && (department !== "Adult" || !validAdultGroups.includes(adultGroup))) || !["Cellgroup Leader", "Cellgroup Member", "N/A"].includes(cellGroupRole)) {
      return NextResponse.json({ ok: false, error: "Check optional age, department, adult group, and cell group role values." }, { status: 400 });
    }
    if (contactNumber.length > 32) return NextResponse.json({ ok: false, error: "Contact numbers can be up to 32 characters." }, { status: 400 });
    if (isFirstTimer && !invitedBy) return NextResponse.json({ ok: false, error: "Enter who invited this first-time attendee." }, { status: 400 });
    if (invitedBy.length > 120) return NextResponse.json({ ok: false, error: "Inviter names can be up to 120 characters." }, { status: 400 });

    if (body.duplicateReview?.nameConfirmed !== true) {
      const nextIdentity = { firstName, lastName, email: "" };
      const previousIdentity = { firstName: sheetRecord?.firstName || "", lastName: sheetRecord?.lastName || "", email: "" };
      const nameChanged = !findImportDuplicateMatches([nextIdentity], [previousIdentity])[0].name;
      if (nameChanged) {
        const otherRecords = (await listUserInformationRecords(true)).filter((record) => record.rowNumber !== sheetRecord?.rowNumber);
        if (findImportDuplicateMatches([nextIdentity], otherRecords)[0].name) {
          return NextResponse.json({ ok: false, code: "POSSIBLE_DUPLICATE_NAME", error: "A user with this name already exists. Review the duplicate before saving." }, { status: 409 });
        }
      }
    }

    const isSystemRole = role !== "Church Member";
    if (!isSystemRole) {
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ ok: false, error: "Enter a valid email address." }, { status: 400 });
    } else if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ ok: false, error: "A valid email is required for a system account." }, { status: 400 });
    }
    if (email) {
      const duplicateAuth = await getAuthUser(email);
      const duplicateSheet = (await listUserInformationRecords()).some((record) => record.email === email && record.rowNumber !== sheetRecord?.rowNumber);
      if ((duplicateAuth && duplicateAuth.email !== authUser?.email) || duplicateSheet) return NextResponse.json({ ok: false, error: "A user with this email already exists." }, { status: 409 });
    }
    if (isSystemRole && email === (process.env.CLG_ADMIN_EMAIL || "clgncrattendance.2026@gmail.com").trim().toLowerCase()) {
      return NextResponse.json({ ok: false, error: "The system administrator account is reserved." }, { status: 409 });
    }

    const hasSystemAccount = Boolean(authUser && authUser.role !== "Church Member");
    const isNewSystemRole = isSystemRole && role !== existingRole && !hasSystemAccount;
    const needsActivationEmail = isNewSystemRole && !(authUser?.emailVerified && authUser.passwordHash);
    if (needsActivationEmail && (!isEmailDeliveryConfigured() || !process.env.CLG_AUTH_SECRET)) {
      return NextResponse.json({ ok: false, error: "Configure CLG_AUTH_SECRET and SMTP email before assigning a role with sign-in access." }, { status: 503 });
    }

    const normalizedInput = { role, lastName, firstName, middleInitial, email, age, address, localArea, department, adultGroup, cellGroup, ministry, cellGroupRole, contactNumber, isFirstTimer, invitedBy };
    const previousLeaderName = sheetRecord?.cellGroup.trim()
      || [sheetRecord?.firstName || "", sheetRecord?.middleInitial ? `${sheetRecord.middleInitial.replace(/\.$/, "")}.` : "", sheetRecord?.lastName || ""].filter(Boolean).join(" ");
    const leaderNameChange = sheetRecord?.cellGroupRole === "Cellgroup Leader" && cellGroupRole === "Cellgroup Leader"
      ? { from: previousLeaderName, to: cellGroup }
      : undefined;
    const previousAuthUser = authUser;
    const nextName = [firstName, middleInitial ? `${middleInitial}.` : "", lastName].filter(Boolean).join(" ");
    const nextAuthStatus = role === "Church Member" ? "No access" : authUser?.role !== "Church Member" && authUser ? authUser.status : authUser?.status === "Inactive" ? "Inactive" : "Active";
    const shouldSaveAuthUser = Boolean(authUser || isNewSystemRole);
    if (shouldSaveAuthUser) await saveAuthUser({ email, name: nextName, role: role as AccountRole, status: nextAuthStatus });

    try {
      if (sheetRecord) await updateUserInformationRecord(sheetRecord.rowNumber, toSheetValues(normalizedInput), leaderNameChange);
      else await appendAttendee(toSheetValues(normalizedInput));
    } catch (error) {
      if (shouldSaveAuthUser) {
        if (previousAuthUser) await saveAuthUser({ email: previousAuthUser.email, name: previousAuthUser.name, role: previousAuthUser.role, status: previousAuthUser.status });
        else await deleteAuthUserIfUnverified(email);
      }
      throw error;
    }

    if (needsActivationEmail) {
      let token = "";
      try {
        token = await issueActionToken(email, "activate");
        await sendPasswordActionEmail(email, token, "activate");
      } catch {
        if (token) await deleteActionToken(token);
        return NextResponse.json({ ok: true, warning: "User updated, but the activation email could not be sent. Check SMTP settings." });
      }
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to update the user.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function DELETE(request: Request, { params }: { params: { id: string } }) {
  const editorRole = await getVerifiedAccountRole(request.headers);
  const editorEmail = (request.headers.get("x-clg-account-email") || "").trim().toLowerCase();
  if (!editorRole) return NextResponse.json({ ok: false, error: "Your session is no longer active. Sign in again." }, { status: 401 });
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
