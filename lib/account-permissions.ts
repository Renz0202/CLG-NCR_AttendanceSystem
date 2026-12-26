import { isSettingsAdmin, type AccountRole } from "./auth";

export function canResendVerification(actor: AccountRole | null, target: AccountRole, actorEmail: string) {
  if (!["Superadmin", "Ushering Head", "Ushering Assistant Head", "Usherette"].includes(target)) return false;
  if (target === "Superadmin") return actor === "Superadmin" && isSettingsAdmin(actorEmail, actor);
  return actor === "Superadmin";
}
