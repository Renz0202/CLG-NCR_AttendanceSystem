import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { createClient, type Client, type Transaction } from "@libsql/client";
import type { AccountRole } from "./auth";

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
type DatabaseConnection =
  | { kind: "local"; database: LocalDatabase }
  | { kind: "turso"; client: Client };
type AuthUser = {
  email: string;
  name: string;
  role: AccountRole;
  status: "Active" | "Inactive" | "No access";
  passwordHash: string | null;
  emailVerified: boolean;
};
type ActionPurpose = "activate" | "reset";

const globalDatabase = globalThis as typeof globalThis & {
  __clgAuthConnection?: DatabaseConnection;
  __clgAuthSchemaReady?: Promise<void>;
  __clgAssistantHeadRoleMigration?: Promise<void>;
};

const createAuthUsersTableStatement = `CREATE TABLE IF NOT EXISTS auth_users (
    email TEXT PRIMARY KEY COLLATE NOCASE,
    full_name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('Superadmin', 'Ushering Head', 'Ushering Assistant Head', 'Usherette', 'Church Member')),
    status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive', 'No access')),
    password_hash TEXT,
    email_verified INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`;

const schemaStatements = [
  createAuthUsersTableStatement,
  `CREATE TABLE IF NOT EXISTS auth_action_tokens (
    token_hash TEXT PRIMARY KEY,
    email TEXT NOT NULL COLLATE NOCASE,
    purpose TEXT NOT NULL CHECK (purpose IN ('activate', 'reset')),
    expires_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  "CREATE INDEX IF NOT EXISTS auth_action_tokens_email_idx ON auth_action_tokens(email, purpose)",
  `CREATE TABLE IF NOT EXISTS auth_rate_limits (
    scope TEXT NOT NULL,
    action TEXT NOT NULL,
    window_started_at INTEGER NOT NULL,
    attempts INTEGER NOT NULL,
    PRIMARY KEY (scope, action)
  )`
];

function getConnection(): DatabaseConnection {
  if (globalDatabase.__clgAuthConnection) return globalDatabase.__clgAuthConnection;

  const databaseUrl = process.env.TURSO_DATABASE_URL?.trim();
  const authToken = process.env.TURSO_AUTH_TOKEN?.trim();
  if (databaseUrl || authToken) {
    if (!databaseUrl || !authToken) throw new Error("Set both TURSO_DATABASE_URL and TURSO_AUTH_TOKEN.");
    const connection: DatabaseConnection = { kind: "turso", client: createClient({ url: databaseUrl, authToken }) };
    globalDatabase.__clgAuthConnection = connection;
    return connection;
  }

  if (process.env.VERCEL === "1") throw new Error("Turso is required on Vercel. Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN.");

  const databasePath = path.resolve(process.env.CLG_AUTH_DB_PATH || path.join(process.cwd(), "data", "auth.sqlite"));
  mkdirSync(path.dirname(databasePath), { recursive: true });
  const { DatabaseSync } = require("node:sqlite") as { DatabaseSync: new (filename: string, options?: { timeout?: number }) => LocalDatabase };
  const database = new DatabaseSync(databasePath, { timeout: 5000 });
  database.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  const connection: DatabaseConnection = { kind: "local", database };
  globalDatabase.__clgAuthConnection = connection;
  return connection;
}

async function ensureSchema(connection = getConnection()) {
  if (!globalDatabase.__clgAuthSchemaReady) {
    globalDatabase.__clgAuthSchemaReady = (async () => {
      if (connection.kind === "local") connection.database.exec(schemaStatements.join(";\n"));
      else await connection.client.batch(schemaStatements.map((sql) => ({ sql })), "write");
    })();
  }
  try {
    await globalDatabase.__clgAuthSchemaReady;
  } catch (error) {
    globalDatabase.__clgAuthSchemaReady = undefined;
    throw error;
  }

  if (!globalDatabase.__clgAssistantHeadRoleMigration) {
    globalDatabase.__clgAssistantHeadRoleMigration = (async () => {
      await withWriteTransaction(connection, async (transaction) => {
        const authUsersTable = await selectOne(connection, "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'auth_users'", [], transaction);
        const currentSql = typeof authUsersTable?.sql === "string" ? authUsersTable.sql : "";
        if (!currentSql || currentSql.includes("'Ushering Assistant Head'")) return;

        await execute(connection, "ALTER TABLE auth_users RENAME TO auth_users_before_assistant_head", [], transaction);
        await execute(connection, createAuthUsersTableStatement, [], transaction);
        await execute(connection, `
          INSERT INTO auth_users(email, full_name, role, status, password_hash, email_verified, created_at, updated_at)
          SELECT email, full_name, role, status, password_hash, email_verified, created_at, updated_at
          FROM auth_users_before_assistant_head
        `, [], transaction);
        await execute(connection, "DROP TABLE auth_users_before_assistant_head", [], transaction);
      });
    })();
  }
  try {
    await globalDatabase.__clgAssistantHeadRoleMigration;
  } catch (error) {
    globalDatabase.__clgAssistantHeadRoleMigration = undefined;
    throw error;
  }
}

async function execute(connection: DatabaseConnection, sql: string, values: SqlValue[] = [], transaction?: Transaction) {
  if (connection.kind === "local") return connection.database.prepare(sql).run(...values);
  const result = transaction
    ? await transaction.execute({ sql, args: values })
    : await connection.client.execute({ sql, args: values });
  return { changes: Number(result.rowsAffected) };
}

async function selectOne(connection: DatabaseConnection, sql: string, values: SqlValue[] = [], transaction?: Transaction) {
  if (connection.kind === "local") return connection.database.prepare(sql).get(...values);
  const result = transaction
    ? await transaction.execute({ sql, args: values })
    : await connection.client.execute({ sql, args: values });
  return result.rows[0] as unknown as SqlRow | undefined;
}

async function selectAll(connection: DatabaseConnection, sql: string, values: SqlValue[] = []) {
  if (connection.kind === "local") return connection.database.prepare(sql).all(...values);
  const result = await connection.client.execute({ sql, args: values });
  return result.rows as unknown as SqlRow[];
}

async function withWriteTransaction<T>(connection: DatabaseConnection, action: (transaction?: Transaction) => Promise<T>) {
  if (connection.kind === "local") {
    connection.database.exec("BEGIN IMMEDIATE");
    try {
      const result = await action();
      connection.database.exec("COMMIT");
      return result;
    } catch (error) {
      connection.database.exec("ROLLBACK");
      throw error;
    }
  }

  const transaction = await connection.client.transaction("write");
  try {
    const result = await action(transaction);
    await transaction.commit();
    return result;
  } catch (error) {
    await transaction.rollback();
    throw error;
  } finally {
    transaction.close();
  }
}

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

function toAuthUser(row: SqlRow | undefined): AuthUser | null {
  if (!row || typeof row.email !== "string" || typeof row.full_name !== "string" || typeof row.role !== "string") return null;
  return {
    email: row.email,
    name: row.full_name,
    role: row.role as AccountRole,
    status: row.status === "Inactive" || row.status === "No access" ? row.status : "Active",
    passwordHash: typeof row.password_hash === "string" ? row.password_hash : null,
    emailVerified: Number(row.email_verified) === 1
  };
}

export async function getAuthUser(email: string) {
  const connection = getConnection();
  await ensureSchema(connection);
  const row = await selectOne(connection, "SELECT email, full_name, role, status, password_hash, email_verified FROM auth_users WHERE email = ? COLLATE NOCASE", [normalizeEmail(email)]);
  return toAuthUser(row);
}

export async function listAuthUsers() {
  const connection = getConnection();
  await ensureSchema(connection);
  return (await selectAll(connection, "SELECT email, full_name, role, status, password_hash, email_verified FROM auth_users ORDER BY full_name COLLATE NOCASE"))
    .map(toAuthUser)
    .filter((user): user is AuthUser => user !== null);
}

export async function createAuthUser(input: { email: string; name: string; role: AccountRole }) {
  const connection = getConnection();
  await ensureSchema(connection);
  const now = Date.now();
  await execute(connection, "INSERT INTO auth_users(email, full_name, role, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)", [normalizeEmail(input.email), input.name.trim(), input.role, "Active", now, now]);
}

export async function saveAuthUser(input: { email: string; name: string; role: AccountRole; status?: AuthUser["status"] }) {
  const connection = getConnection();
  await ensureSchema(connection);
  const now = Date.now();
  const email = normalizeEmail(input.email);
  await withWriteTransaction(connection, async (transaction) => {
    await execute(connection, `
      INSERT INTO auth_users(email, full_name, role, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(email) DO UPDATE SET
        full_name = excluded.full_name,
        role = excluded.role,
        status = excluded.status,
        updated_at = excluded.updated_at
    `, [email, input.name.trim(), input.role, input.status || (input.role === "Church Member" ? "No access" : "Active"), now, now], transaction);
  });
  return getAuthUser(email);
}

export async function deleteAuthUserIfUnverified(email: string) {
  const connection = getConnection();
  await ensureSchema(connection);
  await withWriteTransaction(connection, async (transaction) => {
    const normalized = normalizeEmail(email);
    await execute(connection, "DELETE FROM auth_action_tokens WHERE email = ? COLLATE NOCASE", [normalized], transaction);
    await execute(connection, "DELETE FROM auth_users WHERE email = ? COLLATE NOCASE AND email_verified = 0 AND password_hash IS NULL", [normalized], transaction);
  });
}

export async function deleteAuthUser(email: string) {
  const connection = getConnection();
  await ensureSchema(connection);
  return withWriteTransaction(connection, async (transaction) => {
    const normalized = normalizeEmail(email);
    await execute(connection, "DELETE FROM auth_action_tokens WHERE email = ? COLLATE NOCASE", [normalized], transaction);
    const result = await execute(connection, "DELETE FROM auth_users WHERE email = ? COLLATE NOCASE", [normalized], transaction);
    return result.changes > 0;
  });
}

function derivePassword(password: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 64, (error, key) => error ? reject(error) : resolve(key as Buffer));
  });
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const hash = await derivePassword(password, salt);
  return `scrypt$${salt.toString("hex")}$${hash.toString("hex")}`;
}

export async function verifyPassword(password: string, storedHash: string) {
  const [scheme, saltText, hashText, extra] = storedHash.split("$");
  if (scheme !== "scrypt" || !saltText || !hashText || extra) return false;
  try {
    const salt = Buffer.from(saltText, "hex");
    const expected = Buffer.from(hashText, "hex");
    if (salt.length !== 16 || expected.length !== 64) return false;
    const actual = await derivePassword(password, salt);
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export async function issueActionToken(email: string, purpose: ActionPurpose, lifetimeMs = 30 * 60 * 1000) {
  const connection = getConnection();
  await ensureSchema(connection);
  const token = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const now = Date.now();
  await withWriteTransaction(connection, async (transaction) => {
    await execute(connection, "DELETE FROM auth_action_tokens WHERE email = ? COLLATE NOCASE AND purpose = ?", [normalizeEmail(email), purpose], transaction);
    await execute(connection, "INSERT INTO auth_action_tokens(token_hash, email, purpose, expires_at, created_at) VALUES (?, ?, ?, ?, ?)", [tokenHash, normalizeEmail(email), purpose, now + lifetimeMs, now], transaction);
  });
  return token;
}

export async function deleteActionToken(token: string) {
  const connection = getConnection();
  await ensureSchema(connection);
  const tokenHash = createHash("sha256").update(token).digest("hex");
  await execute(connection, "DELETE FROM auth_action_tokens WHERE token_hash = ?", [tokenHash]);
}

export async function setPasswordFromActionToken(token: string, password: string) {
  const connection = getConnection();
  await ensureSchema(connection);
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const record = await selectOne(connection, "SELECT email, purpose FROM auth_action_tokens WHERE token_hash = ? AND expires_at > ?", [tokenHash, Date.now()]);
  if (typeof record?.email !== "string" || (record.purpose !== "activate" && record.purpose !== "reset")) return null;
  const recordEmail = record.email;
  const recordPurpose = record.purpose;

  const passwordHash = await hashPassword(password);
  return withWriteTransaction(connection, async (transaction) => {
    const stillValid = await selectOne(connection, "SELECT email, purpose FROM auth_action_tokens WHERE token_hash = ? AND expires_at > ?", [tokenHash, Date.now()], transaction);
    if (typeof stillValid?.email !== "string" || stillValid.email !== recordEmail || stillValid.purpose !== recordPurpose) return null;

    const updated = await execute(connection, `
      UPDATE auth_users
      SET password_hash = ?, email_verified = CASE WHEN ? = 'activate' THEN 1 ELSE email_verified END, updated_at = ?
      WHERE email = ? COLLATE NOCASE AND status = 'Active'
    `, [passwordHash, recordPurpose, Date.now(), recordEmail], transaction);
    if (updated.changes !== 1) return null;
    await execute(connection, "DELETE FROM auth_action_tokens WHERE token_hash = ?", [tokenHash], transaction);
    return { email: recordEmail, purpose: recordPurpose };
  });
}

export async function consumeRateLimit(scope: string, action: string, limit: number, windowMs: number) {
  const connection = getConnection();
  await ensureSchema(connection);
  const now = Date.now();
  return withWriteTransaction(connection, async (transaction) => {
    const current = await selectOne(connection, "SELECT window_started_at, attempts FROM auth_rate_limits WHERE scope = ? AND action = ?", [scope, action], transaction);
    const startedAt = Number(current?.window_started_at);
    const attempts = Number(current?.attempts);
    if (!Number.isFinite(startedAt) || !Number.isFinite(attempts) || now - startedAt >= windowMs) {
      await execute(connection, `
        INSERT INTO auth_rate_limits(scope, action, window_started_at, attempts) VALUES (?, ?, ?, 1)
        ON CONFLICT(scope, action) DO UPDATE SET window_started_at = excluded.window_started_at, attempts = 1
      `, [scope, action, now], transaction);
      return true;
    }
    if (attempts >= limit) return false;
    await execute(connection, "UPDATE auth_rate_limits SET attempts = attempts + 1 WHERE scope = ? AND action = ?", [scope, action], transaction);
    return true;
  });
}
