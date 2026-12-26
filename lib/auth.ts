const encoder = new TextEncoder();

export const SESSION_COOKIE_NAME = "clg-ncr-password-session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 8;
export const ACCOUNT_ROLES = ["Superadmin", "Ushering Head", "Ushering Assistant Head", "Usherette", "Church Member"] as const;
export type AccountRole = (typeof ACCOUNT_ROLES)[number];
export const ADMIN_EMAIL = "clgncrattendance.2026@gmail.com";

export function isProtectedAdminEmail(email: string) {
  return email.trim().toLowerCase() === ADMIN_EMAIL;
}

export function isSettingsAdmin(email: string, role: AccountRole) {
  return role === "Superadmin" && email.trim().toLowerCase() === ADMIN_EMAIL;
}

export function isAccountRole(value: unknown): value is AccountRole {
  return typeof value === "string" && ACCOUNT_ROLES.includes(value as AccountRole);
}

type SessionPayload = {
  email: string;
  role: AccountRole;
  expiresAt: number;
};

function encodeBase64Url(bytes: Uint8Array) {
  let binary = "";
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function decodeBase64Url(value: string) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "="));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function getSigningKey(secret: string) {
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function createSessionToken(email: string, role: AccountRole, secret: string) {
  const payload: SessionPayload = { email: email.toLowerCase(), role, expiresAt: Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SECONDS };
  const encodedPayload = encodeBase64Url(encoder.encode(JSON.stringify(payload)));
  const key = await getSigningKey(secret);
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(encodedPayload));
  return `${encodedPayload}.${encodeBase64Url(new Uint8Array(signature))}`;
}

export async function verifySessionToken(token: string | undefined, secret: string | undefined) {
  if (!token || !secret) return null;
  const [encodedPayload, encodedSignature, extra] = token.split(".");
  if (!encodedPayload || !encodedSignature || extra) return null;

  try {
    const key = await getSigningKey(secret);
    const validSignature = await crypto.subtle.verify("HMAC", key, decodeBase64Url(encodedSignature), encoder.encode(encodedPayload));
    if (!validSignature) return null;

    const payload = JSON.parse(new TextDecoder().decode(decodeBase64Url(encodedPayload))) as SessionPayload;
    if (typeof payload.email !== "string" || !isAccountRole(payload.role) || typeof payload.expiresAt !== "number" || payload.expiresAt <= Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}
