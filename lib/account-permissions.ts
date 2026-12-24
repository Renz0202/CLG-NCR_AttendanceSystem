import type { AccountRole } from "./auth";

export function canResendVerification(actor: AccountRole | null, target: AccountRole) {
  if (!["Ushering Head", "Ushering Assistant Head", "Usherette"].includes(target)) return false;
  return actor === "Superadmin";
}
