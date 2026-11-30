export const SUPER_ADMIN_EMAIL = "mozsoftware@gmail.com";

export function isSuperAdminEmail(email: string | null | undefined) {
  return email?.trim().toLowerCase() === SUPER_ADMIN_EMAIL;
}
