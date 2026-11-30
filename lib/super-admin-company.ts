import { isSuperAdminEmail } from "@/lib/super-admin";

export const SUPER_ADMIN_COMPANY_COOKIE = "super_admin_company_id";

type SessionUser = {
  email?: string | null;
  companyId?: string | null;
  role?: string | null;
};

export function getRequestCompanyId(request: Request, user: SessionUser) {
  if (!isSuperAdminEmail(user.email)) return user.companyId ?? null;

  const cookies = request.headers.get("cookie")?.split(";") ?? [];
  const selectedCompany = cookies
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith(`${SUPER_ADMIN_COMPANY_COOKIE}=`))
    ?.slice(SUPER_ADMIN_COMPANY_COOKIE.length + 1);

  if (!selectedCompany) return null;
  try {
    return decodeURIComponent(selectedCompany);
  } catch {
    return null;
  }
}

export function hasCompanyRoleAccess(user: SessionUser, roles: readonly string[]) {
  return isSuperAdminEmail(user.email) || (user.role !== null && user.role !== undefined && roles.includes(user.role));
}
