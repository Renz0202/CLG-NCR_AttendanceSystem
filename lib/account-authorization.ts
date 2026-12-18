import { isAccountRole, type AccountRole } from "./auth";
import { getAuthUser } from "./auth-store";

export async function getVerifiedAccountRole(headers: Headers): Promise<AccountRole | null> {
  const email = (headers.get("x-clg-account-email") || "").trim().toLowerCase();
  const role = headers.get("x-clg-account-role");
  if (!email || !isAccountRole(role)) return null;

  const user = await getAuthUser(email);
  if (!user || user.role !== role || user.status !== "Active" || !user.emailVerified) return null;
  return user.role;
}
