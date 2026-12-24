export type AttendanceStatus = "Present" | "Late" | "Absent" | "Not marked";

export type AttendanceRecord = {
  id: string;
  date: string;
  service: string;
  name: string;
  time: string;
  status: AttendanceStatus;
};

export function filterAttendanceRowsByPeriod(rows: string[][], startDate: string, endDate: string) {
  if (!rows.length) return rows;
  const headers = rows[0].map((cell) => cell.trim().toLowerCase().replace(/\s+/g, " "));
  const dateIndex = headers.indexOf("date");
  if (dateIndex < 0) return [];
  const inPeriod = (value: string) => {
    const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value.trim());
    const slash = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value.trim());
    const key = iso ? `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`
      : slash ? `${slash[3]}-${slash[1].padStart(2, "0")}-${slash[2].padStart(2, "0")}` : "";
    return Boolean(key && key >= startDate && key <= endDate);
  };
  return [rows[0], ...rows.slice(1).filter((row) => inPeriod(row[dateIndex] || ""))];
}

export function parseAttendanceRows(rows: string[][]): AttendanceRecord[] {
  const headers = (rows[0] || []).map((cell) => cell.trim().toLowerCase().replace(/\s+/g, " "));
  const hasHeaders = headers.some((cell) => ["date", "service", "event", "status"].includes(cell));
  const column = (name: string) => hasHeaders ? headers.indexOf(name) : -1;
  const dateIndex = hasHeaders ? column("date") : 0;
  const serviceIndex = hasHeaders ? (column("service") >= 0 ? column("service") : column("event")) : 1;
  const nameIndex = hasHeaders ? ["name", "attendee", "attendee name"].map(column).find((index) => index >= 0) ?? -1 : 2;
  const timeIndex = hasHeaders ? ["time", "time in"].map(column).find((index) => index >= 0) ?? -1 : 3;
  const statusIndex = hasHeaders ? column("status") : 4;

  return rows.slice(hasHeaders ? 1 : 0).flatMap((row, index) => {
    const date = dateIndex >= 0 ? row[dateIndex]?.trim() || "" : "";
    const service = serviceIndex >= 0 ? row[serviceIndex]?.trim() || "" : "";
    const name = nameIndex >= 0 ? row[nameIndex]?.trim() || "" : "";
    const time = timeIndex >= 0 ? row[timeIndex]?.trim() || "" : "";
    const rawStatus = statusIndex >= 0 ? row[statusIndex]?.trim() || "" : "";
    if (!date || !name || (!rawStatus && (!time || time === "—"))) return [];
    const status = ["Present", "Late", "Absent"].includes(rawStatus)
      ? rawStatus as AttendanceStatus
      : time && time !== "—" ? "Present" : "Not marked";
    return [{ id: `attendance-${index}-${date}-${name}`, date, service: service || "Activity", name, time: time || "—", status }];
  });
}
