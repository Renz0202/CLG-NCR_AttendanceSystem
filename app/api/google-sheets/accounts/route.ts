import { NextResponse } from "next/server";
import { appendAttendee, findUserAccountByEmail, listUserInformationRecords } from "../../../../lib/google-sheets";
import { isAccountRole, type AccountRole } from "../../../../lib/auth";
import { deleteActionToken, deleteAuthUserIfUnverified, getAuthUser, issueActionToken, listAuthUsers, saveAuthUser } from "../../../../lib/auth-store";
import { isEmailDeliveryConfigured, sendPasswordActionEmail } from "../../../../lib/auth-email";

export const runtime = "nodejs";

const validDepartments = ["Adult", "Youth", "Young Professional", "Kids"];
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
  const viewerRole = request.headers.get("x-clg-account-role");
  const viewerEmail = (request.headers.get("x-clg-account-email") || "").trim().toLowerCase();
  if (viewerRole !== "Superadmin" && viewerRole !== "Ushering Head") {
    return NextResponse.json({ ok: false, error: "Your account cannot manage user accounts." }, { status: 403 });
  }

  try {
    const [authUsers, sheetUsers] = await Promise.all([listAuthUsers(), listUserInformationRecords()]);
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
        ministry: ""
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
        ministry: ""
      });
    }

    const visibleUsers = viewerRole === "Ushering Head"
      ? users.filter((user) => user.role === "Church Member" || user.role === "Usherette")
      : users;
    return NextResponse.json({ ok: true, users: visibleUsers });
  } catch (error) {
    return NextResponse.json({ ok: false, error: getAccountsErrorMessage(error) }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const creatorRole = request.headers.get("x-clg-account-role");
  if (creatorRole !== "Superadmin" && creatorRole !== "Ushering Head") {
    return NextResponse.json({ ok: false, error: "Your account cannot create users." }, { status: 403 });
  }

  try {
    const body = await request.json() as {
      firstName?: string; lastName?: string; middleInitial?: string; email?: string; role?: string;
      age?: string; address?: string; localArea?: string; department?: string; cellGroup?: string; ministry?: string;
      cellGroupRole?: string; adultGroup?: string;
    };
    const firstName = body.firstName?.trim() || "";
    const lastName = body.lastName?.trim() || "";
    const middleInitial = body.middleInitial?.trim().replace(/\.$/, "") || "";
    const email = body.email?.trim().toLowerCase() || "";
    const role = body.role?.trim() || "";
    const age = body.age?.trim() || "";
    const address = body.address?.trim() || "";
    const localArea = body.localArea?.trim() || "";
    const department = body.department?.trim() || "";
    const adultGroup = body.adultGroup?.trim() || "";
    const cellGroup = body.cellGroup?.trim() || "";
    let cellGroupRole = body.cellGroupRole?.trim() || "N/A";
    if (cellGroupRole === "Cellgroup Member" && (!cellGroup || cellGroup.toLowerCase() === "n/a")) cellGroupRole = "N/A";
    const ministry = role === "Ushering Head" || role === "Usherette" ? usheringMinistry : body.ministry?.trim() || "";

    if (!firstName || !lastName || !isAccountRole(role)) {
      return NextResponse.json({ ok: false, error: "Enter a first name, last name, and valid role." }, { status: 400 });
    }
    if (role === "Superadmin") {
      return NextResponse.json({ ok: false, error: "Superadmin is reserved for the existing protected account." }, { status: 403 });
    }
    if (creatorRole === "Ushering Head" && !["Usherette", "Church Member"].includes(role)) {
      return NextResponse.json({ ok: false, error: "Ushering Head can manage Usherette and Church Member records only." }, { status: 403 });
    }
    const numericAge = Number(age);
    if (!localArea || (age && (!Number.isInteger(numericAge) || numericAge < 1 || numericAge > 120)) || (department && !validDepartments.includes(department)) || (adultGroup && (department !== "Adult" || !validAdultGroups.includes(adultGroup))) || !["Cellgroup Leader", "Cellgroup Member", "N/A"].includes(cellGroupRole)) {
      return NextResponse.json({ ok: false, error: "Enter a local area. Check optional age, department, adult group, and cell group role values." }, { status: 400 });
    }
    if (role === "Church Member") {
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return NextResponse.json({ ok: false, error: "Enter a valid email address." }, { status: 400 });
      }
      if (email && (await findUserAccountByEmail(email) || await getAuthUser(email))) {
        return NextResponse.json({ ok: false, error: "A user with this email already exists." }, { status: 409 });
      }
      await appendAttendee([role, lastName, firstName, middleInitial, email, age, address, localArea, department, cellGroupRole === "N/A" ? "" : cellGroup, ministry, cellGroupRole, adultGroup]);
      return NextResponse.json({ ok: true, user: { email, name: toManagedUserName(firstName, middleInitial, lastName), role } }, { status: 201 });
    }

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ ok: false, error: "Enter a valid email for an account with system access." }, { status: 400 });
    }
    if (email === (process.env.CLG_ADMIN_EMAIL || "clgncrattendance.2026@gmail.com").trim().toLowerCase()) {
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
      await appendAttendee([role, lastName, firstName, middleInitial, email, age, address, localArea, department, cellGroupRole === "N/A" ? "" : cellGroup, ministry, cellGroupRole, adultGroup]);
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
