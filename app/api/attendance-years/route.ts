import { NextRequest, NextResponse } from "next/server";
import { isSettingsAdmin, SESSION_COOKIE_NAME, verifySessionToken } from "../../../lib/auth";
import { getAuthUser } from "../../../lib/auth-store";
import { activateAttendanceYear, addAttendanceYear, getAttendanceYears, updateAttendanceYear, validateAttendanceYear } from "../../../lib/attendance-year-store";
import { getAttendanceSheetTitle, getMainSpreadsheetId, prepareAttendanceYearSpreadsheet } from "../../../lib/google-sheets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function verifiedAccount(request: NextRequest) {
  const session = await verifySessionToken(request.cookies.get(SESSION_COOKIE_NAME)?.value, process.env.CLG_AUTH_SECRET);
  if (!session || session.role === "Church Member") return null;
  const user = await getAuthUser(session.email);
  return user?.role === session.role && user.status === "Active" && user.emailVerified ? { role: user.role, email: user.email } : null;
}

function responseState(state: Awaited<ReturnType<typeof getAttendanceYears>>, admin: boolean) {
  return { ok: true, activeYearId: state.activeYearId, ...(admin ? { mainSpreadsheetId: getMainSpreadsheetId(), attendanceSheetTitle: getAttendanceSheetTitle() } : {}), years: state.years.map(({ spreadsheetId, ...year }) => admin ? { ...year, spreadsheetId } : year) };
}

function spreadsheetId(value: string) {
  const trimmed = value.trim();
  const match = /^https:\/\/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/.exec(trimmed);
  const id = match?.[1] || trimmed;
  return /^[a-zA-Z0-9_-]{20,}$/.test(id) ? id : "";
}

export async function GET(request: NextRequest) {
  const account = await verifiedAccount(request);
  if (!account) return NextResponse.json({ ok: false, error: "Sign in again to view attendance years." }, { status: 401 });
  return NextResponse.json(responseState(await getAttendanceYears(), isSettingsAdmin(account.email, account.role)), { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  const account = await verifiedAccount(request);
  if (!account || !isSettingsAdmin(account.email, account.role)) return NextResponse.json({ ok: false, error: "Only the configured Superadmin can configure attendance years." }, { status: account ? 403 : 401 });
  try {
    const body = await request.json() as { label?: unknown; startDate?: unknown; endDate?: unknown; spreadsheet?: unknown; createSpreadsheet?: unknown; useMainSpreadsheet?: unknown };
    if (typeof body.label !== "string" || typeof body.startDate !== "string" || typeof body.endDate !== "string") throw new Error("Enter the year name and dates.");
    await validateAttendanceYear(body.label, body.startDate, body.endDate);
    const create = body.createSpreadsheet === true;
    const useMain = body.useMainSpreadsheet === true;
    const linkedId = typeof body.spreadsheet === "string" ? spreadsheetId(body.spreadsheet) : "";
    if ((create && useMain) || ((create || useMain) && linkedId)) throw new Error("Choose one spreadsheet setup option.");
    const id = useMain ? getMainSpreadsheetId() : linkedId;
    if (!create && !id) throw new Error("Enter a valid Google spreadsheet link or ID.");
    const { years } = await getAttendanceYears();
    if (id && years.some((year) => year.spreadsheetId === id)) throw new Error("This spreadsheet is already linked to an attendance year.");
    const target = await prepareAttendanceYearSpreadsheet(body.label.trim(), create ? undefined : id);
    return NextResponse.json(responseState(await addAttendanceYear({ label: body.label, startDate: body.startDate, endDate: body.endDate, spreadsheetId: target }), true), { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not save the attendance year.";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}

export async function PUT(request: NextRequest) {
  const account = await verifiedAccount(request);
  if (!account || !isSettingsAdmin(account.email, account.role)) return NextResponse.json({ ok: false, error: "Only the configured Superadmin can activate attendance years." }, { status: account ? 403 : 401 });
  try {
    const body = await request.json() as { id?: unknown };
    if (typeof body.id !== "string") throw new Error("Choose an attendance year.");
    return NextResponse.json(responseState(await activateAttendanceYear(body.id), true));
  } catch (error) {
    return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : "Could not activate the attendance year." }, { status: 400 });
  }
}

export async function PATCH(request: NextRequest) {
  const account = await verifiedAccount(request);
  if (!account || !isSettingsAdmin(account.email, account.role)) return NextResponse.json({ ok: false, error: "Only the configured Superadmin can edit attendance years." }, { status: account ? 403 : 401 });
  try {
    const body = await request.json() as { id?: unknown; label?: unknown; startDate?: unknown; endDate?: unknown };
    if (typeof body.id !== "string" || typeof body.label !== "string" || typeof body.startDate !== "string" || typeof body.endDate !== "string") throw new Error("Enter the year name and dates.");
    return NextResponse.json(responseState(await updateAttendanceYear(body.id, body.label, body.startDate, body.endDate), true));
  } catch (error) {
    return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : "Could not update the attendance year." }, { status: 400 });
  }
}
