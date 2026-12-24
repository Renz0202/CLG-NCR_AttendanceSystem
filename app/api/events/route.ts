import { NextResponse } from "next/server";
import { createEvent, listEvents, type EventType } from "../../../lib/event-store";
import { ensureAttendanceEventTabs } from "../../../lib/google-sheets";
import { getVerifiedAccountRole } from "../../../lib/account-authorization";
import { resolveAttendanceYear } from "../../../lib/attendance-year-store";

export const runtime = "nodejs";

export async function GET() {
  try {
    const events = await listEvents();
    let warning = "";
    try {
      const year = await resolveAttendanceYear();
      await ensureAttendanceEventTabs(events.map((event) => event.name), year?.spreadsheetId);
    } catch {
      warning = "Event tabs could not be prepared in Google Sheets. Attendance will retry when it is recorded.";
    }
    return NextResponse.json({ ok: true, events, warning });
  } catch {
    return NextResponse.json({ ok: false, error: "Unable to load events." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  try {
    const editorRole = await getVerifiedAccountRole(request.headers);
    if (editorRole !== "Superadmin" && editorRole !== "Ushering Head") {
      return NextResponse.json({ ok: false, error: "Your account cannot manage events." }, { status: editorRole ? 403 : 401 });
    }
    const body = await request.json() as { name?: string; eventType?: EventType; recurrenceDay?: string; activityDate?: string; startTime?: string };
    if (typeof body.name !== "string") return NextResponse.json({ ok: false, error: "Enter an event name." }, { status: 400 });
    const eventType = body.eventType || "activity";
    if (eventType !== "weekly" && eventType !== "activity") return NextResponse.json({ ok: false, error: "Choose whether this is a weekly service or an activity." }, { status: 400 });
    const canManageWeekly = editorRole === "Superadmin";
    const event = await createEvent(body.name, eventType, body.recurrenceDay, body.activityDate, body.startTime, canManageWeekly);
    return NextResponse.json({ ok: true, event }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to create the event.";
    const status = message.includes("already exists") ? 409 : message.includes("Only Superadmin") ? 403 : 400;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
