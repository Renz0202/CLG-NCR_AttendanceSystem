"use client";

import { useEffect, useMemo, useState } from "react";
import { parseAttendanceRows, type AttendanceRecord } from "../../lib/attendance-records";

type EventSummary = {
  dateKey: string;
  date: Date;
  name: string;
  present: number;
  late: number;
  absent: number;
  attendeeNames: Set<string>;
};

type RecentEventAttendanceProps = {
  eventFilter: string;
  refreshVersion: number;
  readOnly?: boolean;
};

function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function parseDate(value: string) {
  const normalized = value.trim();
  const isoDate = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(normalized);
  if (isoDate) return new Date(Number(isoDate[1]), Number(isoDate[2]) - 1, Number(isoDate[3]));

  const slashDate = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(normalized);
  if (slashDate) return new Date(Number(slashDate[3]), Number(slashDate[1]) - 1, Number(slashDate[2]));

  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
}

export default function RecentEventAttendance({ eventFilter, refreshVersion, readOnly = false }: RecentEventAttendanceProps) {
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [loadState, setLoadState] = useState<"loading" | "loaded" | "unavailable">("loading");

  useEffect(() => {
    let active = true;
    setLoadState("loading");

    fetch(`/api/google-sheets/attendance${readOnly ? "?readOnly=1" : ""}`)
      .then(async (response) => {
        if (!response.ok) throw new Error("Attendance records are unavailable.");
        const result = await response.json() as { rows?: string[][] };
        return parseAttendanceRows(result.rows || []);
      })
      .then((loadedRecords) => {
        if (!active) return;
        setRecords(loadedRecords);
        setLoadState("loaded");
      })
      .catch(() => {
        if (!active) return;
        setRecords([]);
        setLoadState("unavailable");
      });

    return () => {
      active = false;
    };
  }, [refreshVersion, readOnly]);

  const summaries = useMemo(() => {
    const grouped = new Map<string, EventSummary & { attendeeStatuses: Map<string, AttendanceRecord["status"]> }>();
    records.forEach((record) => {
      if (eventFilter && record.service !== eventFilter) return;
      const date = parseDate(record.date);
      if (!date) return;
      const key = `${dateKey(date)}|${record.service}`;
      const summary = grouped.get(key) || { dateKey: dateKey(date), date, name: record.service, present: 0, late: 0, absent: 0, attendeeNames: new Set<string>(), attendeeStatuses: new Map<string, AttendanceRecord["status"]>() };
      const attendeeKey = record.name.trim().toLowerCase();
      const previousStatus = summary.attendeeStatuses.get(attendeeKey);
      summary.attendeeNames.add(record.name.trim());
      if (record.status || previousStatus === undefined) summary.attendeeStatuses.set(attendeeKey, record.status);
      grouped.set(key, summary);
    });
    return Array.from(grouped.values()).map((summary) => {
      const statuses = Array.from(summary.attendeeStatuses.values());
      summary.present = statuses.filter((status) => status === "Present").length;
      summary.late = statuses.filter((status) => status === "Late").length;
      summary.absent = statuses.filter((status) => status === "Absent").length;
      return { ...summary, total: summary.attendeeNames.size };
    }).sort((first, second) => second.dateKey.localeCompare(first.dateKey)).slice(0, 4);
  }, [records, eventFilter]);

  const emptyMessage = loadState === "loading"
    ? "Loading event attendance…"
    : loadState === "unavailable"
      ? "Could not load attendance records."
      : "No event attendance records yet.";

  return (
    <div className="chart-card event-attendance-card">
      <div className="card-heading">
        <div>
          <h3>Recent events</h3>
          <p>Attendance from Sundays and other activities</p>
        </div>
        <div className="rate">{summaries.length}<span>events</span></div>
      </div>
      {summaries.length ? <div className="event-summary-list">
        {summaries.map((event) => {
          return <div className="event-summary-row" key={`${event.dateKey}-${event.name}`}>
            <div className="event-summary-main"><strong>{event.name}</strong><span>{event.date.toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric", year: "numeric" })}</span></div>
            <div className="event-summary-counts"><span><i className="dot present"></i>{event.present} present</span><span><i className="dot late"></i>{event.late} late</span><span><i className="dot absent"></i>{event.absent} absent</span></div>
            <div className="event-summary-rate"><strong>{event.total}</strong><span>attendees</span></div>
          </div>;
        })}
      </div> : <div className="event-summary-empty">{emptyMessage}</div>}
    </div>
  );
}
