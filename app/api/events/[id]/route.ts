import { NextResponse } from "next/server";
import { deleteEvent, updateEvent } from "../../../../lib/event-store";
import { getVerifiedAccountRole } from "../../../../lib/account-authorization";

export const runtime = "nodejs";

export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  try {
    const editorRole = await getVerifiedAccountRole(request.headers);
    if (editorRole !== "Superadmin" && editorRole !== "Ushering Head") {
      return NextResponse.json({ ok: false, error: "Your account cannot manage events." }, { status: editorRole ? 403 : 401 });
    }
    const body = await request.json() as { name?: string; recurrenceDay?: string; activityDate?: string; startTime?: string };
    if (typeof body.name !== "string") return NextResponse.json({ ok: false, error: "Enter an event name." }, { status: 400 });
    const canManageWeekly = editorRole === "Superadmin";
    const event = await updateEvent(params.id, body.name, body.recurrenceDay, body.activityDate, body.startTime, canManageWeekly);
    if (!event) return NextResponse.json({ ok: false, error: "Event not found." }, { status: 404 });
    return NextResponse.json({ ok: true, event });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to update the event.";
    const status = message.includes("already exists") ? 409 : message.includes("Only Superadmin") ? 403 : 400;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}

export async function DELETE(request: Request, { params }: { params: { id: string } }) {
  try {
    const editorRole = await getVerifiedAccountRole(request.headers);
    if (editorRole !== "Superadmin" && editorRole !== "Ushering Head") {
      return NextResponse.json({ ok: false, error: "Your account cannot manage events." }, { status: editorRole ? 403 : 401 });
    }
    const canManageWeekly = editorRole === "Superadmin";
    const deleted = await deleteEvent(params.id, canManageWeekly);
    if (!deleted) return NextResponse.json({ ok: false, error: "Event not found." }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to delete the event.";
    return NextResponse.json({ ok: false, error: message }, { status: message.includes("Only Superadmin") ? 403 : 503 });
  }
}
