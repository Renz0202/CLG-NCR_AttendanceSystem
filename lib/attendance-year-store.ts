import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { createClient, type Client } from "@libsql/client";

type Row = Record<string, unknown>;
type Value = string | number | null;
type LocalDatabase = {
  exec(sql: string): void;
  prepare(sql: string): { all(...args: Value[]): Row[]; run(...args: Value[]): { changes: number } };
};
type Connection = { kind: "local"; database: LocalDatabase } | { kind: "turso"; client: Client };
const globalStore = globalThis as typeof globalThis & { __clgYearConnection?: Connection; __clgYearSchema?: Promise<void> };

export type AttendanceYear = {
  id: string;
  label: string;
  startDate: string;
  endDate: string;
  spreadsheetId: string;
};

function connection(): Connection {
  if (globalStore.__clgYearConnection) return globalStore.__clgYearConnection;
  const url = process.env.TURSO_DATABASE_URL?.trim();
  const token = process.env.TURSO_AUTH_TOKEN?.trim();
  if (url || token) {
    if (!url || !token) throw new Error("Set both TURSO_DATABASE_URL and TURSO_AUTH_TOKEN.");
    return globalStore.__clgYearConnection = { kind: "turso", client: createClient({ url, authToken: token }) };
  }
  if (process.env.VERCEL === "1") throw new Error("Turso is required for attendance year settings.");
  const filename = path.resolve(process.env.CLG_AUTH_DB_PATH || path.join(process.cwd(), "data", "auth.sqlite"));
  mkdirSync(path.dirname(filename), { recursive: true });
  const { DatabaseSync } = require("node:sqlite") as { DatabaseSync: new (filename: string) => LocalDatabase };
  const database = new DatabaseSync(filename);
  database.exec("PRAGMA busy_timeout = 5000;");
  return globalStore.__clgYearConnection = { kind: "local", database };
}

async function execute(db: Connection, sql: string, args: Value[] = []) {
  if (db.kind === "local") return { rows: db.database.prepare(sql).all(...args), changes: 0 };
  const result = await db.client.execute({ sql, args });
  return { rows: result.rows as unknown as Row[], changes: Number(result.rowsAffected) };
}

async function write(db: Connection, sql: string, args: Value[] = []) {
  if (db.kind === "local") return Number(db.database.prepare(sql).run(...args).changes);
  return Number((await db.client.execute({ sql, args })).rowsAffected);
}

async function ready() {
  const db = connection();
  if (!globalStore.__clgYearSchema) {
    globalStore.__clgYearSchema = (async () => {
      await write(db, `CREATE TABLE IF NOT EXISTS attendance_years (
        id TEXT PRIMARY KEY, label TEXT NOT NULL, start_date TEXT NOT NULL, end_date TEXT NOT NULL,
        spreadsheet_id TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL
      )`);
      await write(db, `CREATE TABLE IF NOT EXISTS attendance_year_settings (
        id INTEGER PRIMARY KEY CHECK (id = 1), active_year_id TEXT NOT NULL
      )`);
    })();
  }
  try { await globalStore.__clgYearSchema; }
  catch (error) { globalStore.__clgYearSchema = undefined; throw error; }
  return db;
}

function toYear(row: Row): AttendanceYear {
  return { id: String(row.id), label: String(row.label), startDate: String(row.start_date), endDate: String(row.end_date), spreadsheetId: String(row.spreadsheet_id) };
}

export async function getAttendanceYears() {
  const db = await ready();
  const years = (await execute(db, "SELECT * FROM attendance_years ORDER BY start_date DESC")).rows.map(toYear);
  const setting = (await execute(db, "SELECT active_year_id FROM attendance_year_settings WHERE id = 1")).rows[0];
  const activeYearId = typeof setting?.active_year_id === "string" && years.some((year) => year.id === setting.active_year_id) ? setting.active_year_id : null;
  return { years, activeYearId };
}

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export async function validateAttendanceYear(label: string, startDate: string, endDate: string, excludeId?: string) {
  if (!label.trim() || label.trim().length > 80) throw new Error("Enter a year name of up to 80 characters.");
  if (!validDate(startDate) || !validDate(endDate) || startDate > endDate) throw new Error("Enter a valid start and end date.");
  const { years } = await getAttendanceYears();
  if (years.some((year) => year.id !== excludeId && startDate <= year.endDate && endDate >= year.startDate)) throw new Error("These dates overlap an existing attendance year.");
}

export async function updateAttendanceYear(id: string, label: string, startDate: string, endDate: string) {
  await validateAttendanceYear(label, startDate, endDate, id);
  const db = await ready();
  const changes = await write(db, `UPDATE attendance_years SET label = ?, start_date = ?, end_date = ?
    WHERE id = ? AND NOT EXISTS (SELECT 1 FROM attendance_years WHERE id <> ? AND start_date <= ? AND end_date >= ?)`,
  [label.trim(), startDate, endDate, id, id, endDate, startDate]);
  if (!changes) throw new Error("Year not found or its dates overlap another year.");
  return getAttendanceYears();
}

export async function addAttendanceYear(input: Omit<AttendanceYear, "id">) {
  await validateAttendanceYear(input.label, input.startDate, input.endDate);
  const db = await ready();
  const id = randomUUID();
  const changes = await write(db, `INSERT INTO attendance_years(id, label, start_date, end_date, spreadsheet_id, created_at)
    SELECT ?, ?, ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM attendance_years WHERE start_date <= ? AND end_date >= ?)`,
  [id, input.label.trim(), input.startDate, input.endDate, input.spreadsheetId, Date.now(), input.endDate, input.startDate]);
  if (!changes) throw new Error("These dates overlap an existing attendance year.");
  await write(db, "INSERT INTO attendance_year_settings(id, active_year_id) VALUES (1, ?) ON CONFLICT(id) DO NOTHING", [id]);
  return getAttendanceYears();
}

export async function activateAttendanceYear(id: string) {
  const db = await ready();
  const changes = await write(db, `INSERT INTO attendance_year_settings(id, active_year_id)
    SELECT 1, id FROM attendance_years WHERE id = ?
    ON CONFLICT(id) DO UPDATE SET active_year_id = excluded.active_year_id`, [id]);
  if (!changes) throw new Error("Attendance year was not found.");
  return getAttendanceYears();
}

export async function resolveAttendanceYear(id?: string) {
  const { years, activeYearId } = await getAttendanceYears();
  if (id === "legacy") return null;
  if (id) {
    const year = years.find((item) => item.id === id);
    if (!year) throw new Error("Attendance year was not found.");
    return year;
  }
  return years.find((item) => item.id === activeYearId) || null;
}
