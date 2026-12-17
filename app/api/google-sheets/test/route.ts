import { NextResponse } from "next/server";
import { readAttendanceSheet } from "../../../../lib/google-sheets";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const requestedSpreadsheetId = new URL(request.url).searchParams.get("spreadsheetId") || undefined;
    const result = await readAttendanceSheet(requestedSpreadsheetId);
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to connect to Google Sheets.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
