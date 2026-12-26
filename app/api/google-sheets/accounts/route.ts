import { NextResponse } from "next/server";
import { appendAttendee, findUserAccountByEmail, listUserInformationRecords } from "../../../../lib/google-sheets";
import { findImportDuplicateMatches } from "../../../../lib/user-import-duplicates";
import { isAccountRole, isProtectedAdminEmail, isSettingsAdmin, type AccountRole } from "../../../../lib/auth";
import { getVerifiedAccountRole } from "../../../../lib/account-authorization";
import { deleteActionToken, deleteAuthUserIfUnverified, getAuthUser, issueActionToken, listAuthUsers, saveAuthUser } from "../../../../lib/auth-store";
import { isEmailDeliveryConfigured, sendPasswordActionEmail } from "../../../../lib/auth-email";
import { DEPARTMENT_OPTIONS, normalizeDepartment } from "../../../../lib/departments";

export const runtime = "nodejs";

const validDepartments: readonly string[] = DEPARTMENT_OPTIONS;
const validAdultGroups = ["Mens", "Womens"];
const usheringMinistry = "Ushering Ministry";

type ManagedUser = {
  id: string;
  rowNumber: number | null;
  hasAccount: boolean;
  name: string;
  role: AccountRole;
  status: string;
  lastName: string;
  firstName: string;
  middleInitial: string;
  email: string;
  age: string;
  address: string;
  localArea: string;
  department: string;
  adultGroup: string;
  cellGroup: string;
  ministry: string;
  cellGroupRole: string;
  contactNumber: string;
  isFirstTimer: boolean;
  invitedBy: string;
};

function getStatus(authUser: Awaited<ReturnType<typeof listAuthUsers>>[number] | undefined, role: AccountRole) {
  if (!authUser || role === "Church Member") return "No access";
  return authUser.emailVerified ? authUser.status : "Pending verification";
}

function toManagedUserName(firstName: string, middleInitial: string, lastName: string) {
  return [firstName, middleInitial ? `${middleInitial.replace(/\.$/, "")}.` : "", lastName].filter(Boolean).join(" ");
}

function getAccountsErrorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : "Unable to load users.";
  const details = error && typeof error === "object" ? error as { code?: unknown; status?: unknown; response?: { status?: unknown } } : {};
  const status = Number(details.code || details.status || details.response?.status);
  if (status === 403 || /the caller does not have permission/i.test(message)) {
    const serviceEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim();
    const shareStep = serviceEmail
      ? `Share the spreadsheet with ${serviceEmail} as Editor.`
      : "Share the spreadsheet with the configured service account as Editor.";
    return `Google Sheets denied access. ${shareStep} Keep General access set to Restricted, then restart the app and refresh this list.`;
  }
  return message;
}

export async function GET(request: Request) {
  const viewerRole = await getVerifiedAccountRole(request.headers);
  const viewerEmail = (request.headers.get("x-clg-account-email") || "").trim().toLowerCase();
  if (!viewerRole) return NextResponse.json({ ok: false, error: "Your session is no longer active. Sign in again." }, { status: 401 });
  if (viewerRole !== "Superadmin" && viewerRole !== "Ushering Head" && viewerRole !== "Ushering Assistant Head") {
    return NextResponse.json({ ok: false, error: "Your account cannot manage user accounts." }, { status: 403 });
  }

  try {
    const [authUsers, sheetUsers] = await Promise.all([listAuthUsers(), listUserInformationRecords(new URL(request.url).searchParams.get("readOnly") === "1")]);
    const authByEmail = new Map(authUsers.map((user) => [user.email.toLowerCase(), user]));
    const matchedEmails = new Set<string>();
    const users: ManagedUser[] = sheetUsers.map((record) => {
      const authUser = record.email ? authByEmail.get(record.email) : undefined;
      const role = authUser?.role || record.role;
      const email = authUser?.email || record.email;
      if (authUser) matchedEmails.add(authUser.email.toLowerCase());
      return {
        id: `row-${record.rowNumber}`,
        hasAccount: Boolean(authUser && authUser.role !== "Church Member"),
        name: toManagedUserName(record.firstName, record.middleInitial, record.lastName),
        ...record,
        department: normalizeDepartment(record.department) || record.department,
        email,
        role,
        status: getStatus(authUser, role)
      };
    });

    for (const authUser of authUsers) {
      if (matchedEmails.has(authUser.email.toLowerCase())) continue;
      const [firstName = "", ...lastNameParts] = authUser.name.trim().split(/\s+/);
      users.push({
        id: `account-${authUser.email.toLowerCase()}`,
        rowNumber: null,
        hasAccount: authUser.role !== "Church Member",
        name: authUser.name,
        role: authUser.role,
        status: getStatus(authUser, authUser.role),
        lastName: lastNameParts.join(" "),
        firstName,
        middleInitial: "",
        email: authUser.email,
        age: "",
        address: "",
        localArea: "",
        department: "",
        adultGroup: "",
        cellGroup: "",
        cellGroupRole: "",
        ministry: "",
        contactNumber: "",
        isFirstTimer: false,
        invitedBy: ""
      });
    }

    if (viewerRole === "Superadmin" && viewerEmail && !authByEmail.has(viewerEmail)) {
      users.unshift({
        id: `account-${viewerEmail}`,
        rowNumber: null,
        hasAccount: true,
        name: "Superadmin",
        role: "Superadmin",
        status: "Active",
        lastName: "",
        firstName: "Superadmin",
        middleInitial: "",
        email: viewerEmail,
        age: "",
        address: "",
        localArea: "",
        department: "",
        adultGroup: "",
        cellGroup: "",
        cellGroupRole: "",
        ministry: "",
        contactNumber: "",
        isFirstTimer: false,
        invitedBy: ""
      });
    }

    const visibleUsers = viewerRole === "Ushering Head"
      ? users.filter((user) => ["Church Member", "Usherette", "Ushering Assistant Head"].includes(user.role))
      : viewerRole === "Ushering Assistant Head"
        ? users.filter((user) => user.role === "Church Member" || user.role === "Usherette")
        : users;
    return NextResponse.json({ ok: true, users: visibleUsers.map((user) => ({ ...user, isProtected: isProtectedAdminEmail(user.email) })) });
  } catch (error) {
    return NextResponse.json({ ok: false, error: getAccountsErrorMessage(error) }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const creatorRole = await getVerifiedAccountRole(request.headers);
  if (!creatorRole) return NextResponse.json({ ok: false, error: "Your session is no longer active. Sign in again." }, { status: 401 });
  if (creatorRole !== "Superadmin" && creatorRole !== "Ushering Head" && creatorRole !== "Ushering Assistant Head") {
    return NextResponse.json({ ok: false, error: "Your account cannot create users." }, { status: 403 });
  }

  try {
    const body = await request.json() as {
      firstName?: string; lastName?: string; middleInitial?: string; email?: string; role?: string;
      age?: string; address?: string; localArea?: string; department?: string; cellGroup?: string; ministry?: string;
      cellGroupRole?: string; adultGroup?: string; contactNumber?: string; isFirstTimer?: boolean | string; invitedBy?: string;
    };
    const firstName = body.firstName?.trim() || "";
    const lastName = body.lastName?.trim() || "";
    const middleInitial = body.middleInitial?.trim().replace(/\.$/, "") || "";
    const email = body.email?.trim().toLowerCase() || "";
    const role = body.role?.trim() || "";
    const age = body.age?.trim() || "";
    const address = body.address?.trim() || "";
    const localArea = body.localArea?.trim() || "";
    const rawDepartment = body.department?.trim() || "";
    const department = normalizeDepartment(rawDepartment) || rawDepartment;
    const adultGroup = body.adultGroup?.trim() || "";
    const contactNumber = body.contactNumber?.trim() || "";
    const isFirstTimer = body.isFirstTimer === true || ["yes", "true", "1", "y"].includes(String(body.isFirstTimer || "").trim().toLowerCase());
    const invitedBy = isFirstTimer ? body.invitedBy?.trim() || "" : "";
    let cellGroup = body.cellGroup?.trim() || "";
    let cellGroupRole = body.cellGroupRole?.trim() || "N/A";
    if (cellGroupRole === "Cellgroup Leader") cellGroup = toManagedUserName(firstName, middleInitial, lastName);
    if (cellGroupRole === "Cellgroup Member" && cellGroup.toLowerCase() === "n/a") cellGroupRole = "N/A";
    if (cellGroupRole === "N/A") cellGroup = "";
    const ministry = ["Ushering Head", "Ushering Assistant Head", "Usherette"].includes(role) ? usheringMinistry : body.ministry?.trim() || "";

    if (!firstName || !lastName || !isAccountRole(role)) {
      return NextResponse.json({ ok: false, error: "Enter a first name, last name, and valid role." }, { status: 400 });
    }
    if (role === "Superadmin" && !isSettingsAdmin(request.headers.get("x-clg-account-email") || "", creatorRole)) {
      return NextResponse.json({ ok: false, error: "Only the permanent Superadmin can create Superadmin accounts." }, { status: 403 });
    }
    if (creatorRole === "Ushering Head" && !["Ushering Assistant Head", "Usherette", "Church Member"].includes(role)) {
      return NextResponse.json({ ok: false, error: "Ushering Head can create Ushering Assistant Head, Usherette, and Church Member records only." }, { status: 403 });
    }
    if (creatorRole === "Ushering Assistant Head" && role !== "Church Member") {
      return NextResponse.json({ ok: false, error: "Ushering Assistant Head can add Church Member records only. System roles are assigned by Superadmin or Ushering Head." }, { status: 403 });
    }
    const numericAge = Number(age);
    if ((age && (!Number.isInteger(numericAge) || numericAge < 1 || numericAge > 120)) || (department && !validDepartments.includes(department)) || (adultGroup && (department !== "Adult" || !validAdultGroups.includes(adultGroup))) || !["Cellgroup Leader", "Cellgroup Member", "N/A"].includes(cellGroupRole)) {
      return NextResponse.json({ ok: false, error: "Check optional age, department, adult group, and cell group role values." }, { status: 400 });
    }
    if (contactNumber.length > 32) return NextResponse.json({ ok: false, error: "Contact numbers can be up to 32 characters." }, { status: 400 });
    if (isFirstTimer && !invitedBy) return NextResponse.json({ ok: false, error: "Enter who invited this first-time attendee." }, { status: 400 });
    if (invitedBy.length > 120) return NextResponse.json({ ok: false, error: "Inviter names can be up to 120 characters." }, { status: 400 });
    const records = await listUserInformationRecords(true);
    const [match] = findImportDuplicateMatches([{ firstName, lastName, email }], records);
    if (match.email) return NextResponse.json({ ok: false, error: "A user with this email already exists." }, { status: 409 });
    if (match.name) {
      return NextResponse.json({ ok: false, error: "A user with this first and last name already exists. The record was not saved." }, { status: 409 });
    }
    if (role === "Church Member") {
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return NextResponse.json({ ok: false, error: "Enter a valid email address." }, { status: 400 });
      }
      if (email && (await findUserAccountByEmail(email) || await getAuthUser(email))) {
        return NextResponse.json({ ok: false, error: "A user with this email already exists." }, { status: 409 });
      }
      await appendAttendee([role, lastName, firstName, middleInitial, email, age, address, localArea, department, cellGroup, ministry, cellGroupRole, adultGroup, contactNumber, isFirstTimer ? "Yes" : "No", invitedBy]);
      return NextResponse.json({ ok: true, user: { email, name: toManagedUserName(firstName, middleInitial, lastName), role } }, { status: 201 });
    }

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ ok: false, error: "Enter a valid email for an account with system access." }, { status: 400 });
    }
    if (isProtectedAdminEmail(email)) {
      return NextResponse.json({ ok: false, error: "The system administrator account is reserved." }, { status: 409 });
    }
    if (await getAuthUser(email)) return NextResponse.json({ ok: false, error: "An account with this email already exists." }, { status: 409 });
    if (await findUserAccountByEmail(email)) return NextResponse.json({ ok: false, error: "This email already appears in User Information. Edit that user record instead." }, { status: 409 });
    if (!isEmailDeliveryConfigured() || !process.env.CLG_AUTH_SECRET) {
      return NextResponse.json({ ok: false, error: "Configure CLG_AUTH_SECRET and SMTP email before creating accounts that can sign in." }, { status: 503 });
    }

    const name = toManagedUserName(firstName, middleInitial, lastName);
    await saveAuthUser({ email, name, role });
    try {
      await appendAttendee([role, lastName, firstName, middleInitial, email, age, address, localArea, department, cellGroup, ministry, cellGroupRole, adultGroup, contactNumber, isFirstTimer ? "Yes" : "No", invitedBy]);
    } catch (error) {
      await deleteAuthUserIfUnverified(email);
      throw error;
    }
    const token = await issueActionToken(email, "activate");
    try {
      await sendPasswordActionEmail(email, token, "activate");
    } catch {
      await deleteActionToken(token);
      return NextResponse.json({ ok: false, user: { email, name, role }, error: "User added, but the activation email could not be sent. Check SMTP settings." }, { status: 502 });
    }
    return NextResponse.json({ ok: true, user: { email, name, role } }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to create the user.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
