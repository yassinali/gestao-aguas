import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { isSuperAdminEmail } from "@/lib/super-admin";

export async function redirectSignedInUser() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return;

  if (isSuperAdminEmail(session.user.email)) {
    redirect("/dashboard/companies");
  }
  redirect(session.user.companyId ? "/dashboard" : "/onboarding");
}
