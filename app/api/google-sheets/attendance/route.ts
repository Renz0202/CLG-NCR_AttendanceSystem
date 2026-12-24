import { NextResponse } from "next/server";
import { appendAttendance, readAttendanceSheet } from "../../../../lib/google-sheets";
import { listEvents, weekdays } from "../../../../lib/event-store";
import { getVerifiedAccountRole } from "../../../../lib/account-authorization";
import { resolveAttendanceYear } from "../../../../lib/attendance-year-store";
import { filterAttendanceRowsByPeriod } from "../../../../lib/attendance-records";

export const runtime = "nodejs";

function weekdayFromDateKey(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return weekdays[date.getUTCDay()];
}

export async function GET(request: Request) {
  const viewerRole = await getVerifiedAccountRole(request.headers);
  if (!viewerRole) return NextResponse.json({ ok: false, error: "Your session is no longer active. Sign in again." }, { status: 401 });
  if (viewerRole === "Usherette" || viewerRole === "Church Member") return NextResponse.json({ ok: false, error: "Your account cannot view attendance reports." }, { status: 403 });
  try {
    const params = new URL(request.url).searchParams;
    const year = await resolveAttendanceYear(params.get("yearId") || undefined);
    const result = await readAttendanceSheet(year?.spreadsheetId, params.get("readOnly") === "1");
    const rows = year ? filterAttendanceRowsByPeriod(result.rows, year.startDate, year.endDate) : result.rows;
    return NextResponse.json({ ok: true, rows });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to load attendance records from Google Sheets.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const editorRole = await getVerifiedAccountRole(request.headers);
  if (!editorRole) return NextResponse.json({ ok: false, error: "Your session is no longer active. Sign in again." }, { status: 401 });
  if (editorRole === "Church Member") return NextResponse.json({ ok: false, error: "Your account cannot record attendance." }, { status: 403 });
  try {
    const body = await request.json() as { date?: string; service?: string; name?: string; time?: string; status?: string };
    if (!body.date || !body.service || !body.name || !body.time) {
      return NextResponse.json({ ok: false, error: "date, service, name, and time are required." }, { status: 400 });
    }
    const requestedWeekday = weekdayFromDateKey(body.date);
    if (!requestedWeekday) return NextResponse.json({ ok: false, error: "The attendance date is invalid." }, { status: 400 });
    const year = await resolveAttendanceYear();
    if (year && (body.date < year.startDate || body.date > year.endDate)) {
      return NextResponse.json({ ok: false, error: `Today's date is outside the active attendance year (${year.label}). Ask a Superadmin to activate the matching year.` }, { status: 409 });
    }

    const event = (await listEvents()).find((item) => item.name.toLowerCase() === body.service!.trim().toLowerCase());
    if (!event) return NextResponse.json({ ok: false, error: "This event is not active. No attendance log was saved." }, { status: 404 });
    if (event.eventType === "weekly" && (!event.recurrenceDay || event.recurrenceDay !== requestedWeekday)) {
      return NextResponse.json({
        ok: false,
        error: event.recurrenceDay
          ? `${event.name} is scheduled every ${event.recurrenceDay}. Attendance can only be recorded on that day. No log was saved.`
          : `${event.name} has no scheduled weekday. No attendance log was saved.`
      }, { status: 409 });
    }
    if (event.eventType === "activity" && !event.activityDate) {
      return NextResponse.json({ ok: false, error: `${event.name} has no scheduled date. Set one in Manage Events before recording attendance. No log was saved.` }, { status: 409 });
    }
    if (event.eventType === "activity" && event.activityDate !== body.date) {
      return NextResponse.json({ ok: false, error: `${event.name} is scheduled for ${event.activityDate}. Attendance can only be recorded on that date. No log was saved.` }, { status: 409 });
    }

    const values = [body.date, event.name, body.name, body.time];
    if (body.status) values.push(body.status);
    await appendAttendance(values, year?.spreadsheetId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to save attendance to Google Sheets.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
