import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { createClient, type Client } from "@libsql/client";

type SqlRow = Record<string, unknown>;
type SqlValue = string | number | null;
type LocalStatement = {
  run(...values: SqlValue[]): { changes: number };
  get(...values: SqlValue[]): SqlRow | undefined;
  all(...values: SqlValue[]): SqlRow[];
};
type LocalDatabase = {
  exec(sql: string): void;
  prepare(sql: string): LocalStatement;
};
type EventConnection =
  | { kind: "local"; database: LocalDatabase }
  | { kind: "turso"; client: Client };

export type EventType = "weekly" | "activity";
export type Weekday = "Sunday" | "Monday" | "Tuesday" | "Wednesday" | "Thursday" | "Friday" | "Saturday";
export const weekdays: Weekday[] = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export type ChurchEvent = {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  eventType: EventType;
  recurrenceDay: Weekday | null;
  activityDate: string | null;
  startTime: string | null;
  isDefault: boolean;
};

const defaultWeeklyService = {
  id: "default-divine-service",
  name: "Divine Service"
};

const globalEventDatabase = globalThis as typeof globalThis & {
  __clgEventConnection?: EventConnection;
  __clgEventSchemaReadyWithActivityDate?: Promise<void>;
};

function getConnection(): EventConnection {
  if (globalEventDatabase.__clgEventConnection) return globalEventDatabase.__clgEventConnection;

  const databaseUrl = process.env.TURSO_DATABASE_URL?.trim();
  const authToken = process.env.TURSO_AUTH_TOKEN?.trim();
  if (databaseUrl || authToken) {
    if (!databaseUrl || !authToken) throw new Error("Set both TURSO_DATABASE_URL and TURSO_AUTH_TOKEN.");
    const connection: EventConnection = { kind: "turso", client: createClient({ url: databaseUrl, authToken }) };
    globalEventDatabase.__clgEventConnection = connection;
    return connection;
  }

  if (process.env.VERCEL === "1") throw new Error("Turso is required on Vercel. Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN.");

  const databasePath = path.resolve(process.env.CLG_AUTH_DB_PATH || path.join(process.cwd(), "data", "auth.sqlite"));
  mkdirSync(path.dirname(databasePath), { recursive: true });
  const { DatabaseSync } = require("node:sqlite") as { DatabaseSync: new (filename: string, options?: { timeout?: number }) => LocalDatabase };
  const database = new DatabaseSync(databasePath, { timeout: 5000 });
  database.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;");
  const connection: EventConnection = { kind: "local", database };
  globalEventDatabase.__clgEventConnection = connection;
  return connection;
}

async function selectAll(connection: EventConnection, sql: string, values: SqlValue[] = []) {
  if (connection.kind === "local") return connection.database.prepare(sql).all(...values);
  const result = await connection.client.execute({ sql, args: values });
  return result.rows as unknown as SqlRow[];
}

async function selectOne(connection: EventConnection, sql: string, values: SqlValue[] = []) {
  if (connection.kind === "local") return connection.database.prepare(sql).get(...values);
  const result = await connection.client.execute({ sql, args: values });
  return result.rows[0] as unknown as SqlRow | undefined;
}

async function execute(connection: EventConnection, sql: string, values: SqlValue[] = []) {
  if (connection.kind === "local") return connection.database.prepare(sql).run(...values).changes;
  const result = await connection.client.execute({ sql, args: values });
  return Number(result.rowsAffected);
}

async function ensureSchema(connection = getConnection()) {
  if (!globalEventDatabase.__clgEventSchemaReadyWithActivityDate) {
    globalEventDatabase.__clgEventSchemaReadyWithActivityDate = (async () => {
      const legacySchema = `CREATE TABLE IF NOT EXISTS attendance_events (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL COLLATE NOCASE UNIQUE,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )`;
      const catalogSchema = `CREATE TABLE IF NOT EXISTS attendance_event_catalog (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        event_type TEXT NOT NULL CHECK (event_type IN ('weekly', 'activity')),
        recurrence_day TEXT,
        active INTEGER NOT NULL DEFAULT 1,
        is_default INTEGER NOT NULL DEFAULT 0
      )`;
      if (connection.kind === "local") {
        connection.database.exec(legacySchema);
        connection.database.exec(catalogSchema);
      } else {
        await connection.client.execute(legacySchema);
        await connection.client.execute(catalogSchema);
      }

      try {
        await execute(connection, "ALTER TABLE attendance_event_catalog ADD COLUMN start_time TEXT");
      } catch (error) {
        const message = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
        if (!message.includes("duplicate column") && !message.includes("already exists")) throw error;
      }
      try {
        await execute(connection, "ALTER TABLE attendance_event_catalog ADD COLUMN event_date TEXT");
      } catch (error) {
        const message = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
        if (!message.includes("duplicate column") && !message.includes("already exists")) throw error;
      }

      const oldEvents = await selectAll(connection, "SELECT id, name, created_at, updated_at FROM attendance_events");
      for (const row of oldEvents) {
        const id = String(row.id);
        const name = String(row.name).trim();
        const isDefault = name.toLowerCase() === defaultWeeklyService.name.toLowerCase();
        await execute(connection, `INSERT INTO attendance_event_catalog
          (id, name, created_at, updated_at, event_type, recurrence_day, active, is_default)
          VALUES (?, ?, ?, ?, ?, ?, 1, ?)
          ON CONFLICT(id) DO NOTHING`, [id, name, Number(row.created_at), Number(row.updated_at), isDefault ? "weekly" : "activity", isDefault ? "Sunday" : null, isDefault ? 1 : 0]);
      }

      const existingDefault = await selectOne(connection, "SELECT id FROM attendance_event_catalog WHERE is_default = 1 OR LOWER(TRIM(name)) = LOWER(?) LIMIT 1", [defaultWeeklyService.name]);
      if (existingDefault) {
        await execute(connection, "UPDATE attendance_event_catalog SET event_type = 'weekly', recurrence_day = COALESCE(recurrence_day, 'Sunday'), is_default = 1 WHERE id = ?", [String(existingDefault.id)]);
      } else {
        const now = Date.now();
        await execute(connection, `INSERT INTO attendance_event_catalog
          (id, name, created_at, updated_at, event_type, recurrence_day, active, is_default)
          VALUES (?, ?, ?, ?, 'weekly', 'Sunday', 1, 1)`, [defaultWeeklyService.id, defaultWeeklyService.name, now, now]);
      }
    })();
  }
  await globalEventDatabase.__clgEventSchemaReadyWithActivityDate;
}

function toEvent(row: SqlRow): ChurchEvent {
  const rawDay = String(row.recurrence_day || "");
  return {
    id: String(row.id),
    name: String(row.name),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
    eventType: row.event_type === "weekly" ? "weekly" : "activity",
    recurrenceDay: weekdays.includes(rawDay as Weekday) ? rawDay as Weekday : null,
    activityDate: row.event_date ? String(row.event_date) : null,
    startTime: row.start_time ? String(row.start_time) : null,
    isDefault: Number(row.is_default) === 1
  };
}

function validateName(value: string) {
  const name = value.trim();
  if (!name) throw new Error("Enter an event name.");
  if (name.length > 80) throw new Error("Event names can be up to 80 characters.");
  if (/[\u0000-\u001f\u007f]/.test(name)) throw new Error("Event names cannot contain line breaks or control characters.");
  return name;
}

function validateWeekday(value: string | undefined): Weekday {
  if (!value || !weekdays.includes(value as Weekday)) throw new Error("Choose a valid day for this weekly service.");
  return value as Weekday;
}

function validateStartTime(value: string | undefined): string {
  if (!value || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) throw new Error("Choose a valid event start time.");
  return value;
}

function validateActivityDate(value: string | undefined): string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("Choose a valid date for this activity.");
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) throw new Error("Choose a valid date for this activity.");
  return value;
}

export async function listEvents() {
  const connection = getConnection();
  await ensureSchema(connection);
  const rows = await selectAll(connection, `SELECT id, name, created_at, updated_at, event_type, recurrence_day, event_date, start_time, is_default
    FROM attendance_event_catalog WHERE active = 1
    ORDER BY CASE WHEN event_type = 'weekly' THEN 0 ELSE 1 END, name COLLATE NOCASE`);
  return rows.map(toEvent);
}

export async function createEvent(value: string, eventType: EventType = "activity", recurrenceDay?: string, activityDate?: string, startTime?: string, canManageWeekly = false) {
  const connection = getConnection();
  await ensureSchema(connection);
  if (eventType !== "weekly" && eventType !== "activity") throw new Error("Choose whether this is a weekly service or an activity.");
  if (eventType === "weekly" && !canManageWeekly) throw new Error("Only Superadmin can manage weekly services.");
  const name = validateName(value);
  const day = eventType === "weekly" ? validateWeekday(recurrenceDay) : null;
  const date = eventType === "activity" ? validateActivityDate(activityDate) : null;
  const start = validateStartTime(startTime);
  const existing = await selectOne(connection, "SELECT id FROM attendance_event_catalog WHERE name = ? COLLATE NOCASE AND active = 1", [name]);
  if (existing) throw new Error("An active event with this name already exists.");

  const now = Date.now();
  const id = randomUUID();
  await execute(connection, `INSERT INTO attendance_event_catalog
    (id, name, created_at, updated_at, event_type, recurrence_day, event_date, start_time, active, is_default)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 0)`, [id, name, now, now, eventType, day, date, start]);
  const event = await selectOne(connection, `SELECT id, name, created_at, updated_at, event_type, recurrence_day, event_date, start_time, is_default
    FROM attendance_event_catalog WHERE id = ?`, [id]);
  if (!event) throw new Error("The event was saved but could not be loaded.");
  return toEvent(event);
}

export async function updateEvent(id: string, value: string, recurrenceDay?: string, activityDate?: string, startTime?: string, canManageWeekly = false) {
  const connection = getConnection();
  await ensureSchema(connection);
  const current = await selectOne(connection, "SELECT id, event_type, active FROM attendance_event_catalog WHERE id = ?", [id]);
  if (!current || Number(current.active) !== 1) return null;
  const isWeekly = current.event_type === "weekly";
  if (isWeekly && !canManageWeekly) throw new Error("Only Superadmin can manage weekly services.");
  const name = validateName(value);
  const day = isWeekly ? validateWeekday(recurrenceDay) : null;
  const date = isWeekly ? null : validateActivityDate(activityDate);
  const start = validateStartTime(startTime);
  const existing = await selectOne(connection, "SELECT id FROM attendance_event_catalog WHERE name = ? COLLATE NOCASE AND active = 1 AND id != ?", [name, id]);
  if (existing) throw new Error("An active event with this name already exists.");

  await execute(connection, "UPDATE attendance_event_catalog SET name = ?, recurrence_day = ?, event_date = ?, start_time = ?, updated_at = ? WHERE id = ? AND active = 1", [name, day, date, start, Date.now(), id]);
  const updated = await selectOne(connection, `SELECT id, name, created_at, updated_at, event_type, recurrence_day, event_date, start_time, is_default
    FROM attendance_event_catalog WHERE id = ? AND active = 1`, [id]);
  return updated ? toEvent(updated) : null;
}

export async function deleteEvent(id: string, canManageWeekly = false) {
  const connection = getConnection();
  await ensureSchema(connection);
  const current = await selectOne(connection, "SELECT id, event_type, active FROM attendance_event_catalog WHERE id = ?", [id]);
  if (!current || Number(current.active) !== 1) return false;
  if (current.event_type === "weekly" && !canManageWeekly) throw new Error("Only Superadmin can manage weekly services.");
  return (await execute(connection, "UPDATE attendance_event_catalog SET active = 0, updated_at = ? WHERE id = ? AND active = 1", [Date.now(), id])) > 0;
}
