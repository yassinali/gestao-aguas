import { auth } from "@/lib/auth";
import {
  getSubscriptionStatus,
  PLAN_DURATION_DAYS,
  PLAN_PRICE_MZN,
  TRIAL_DURATION_DAYS,
} from "@/lib/subscription";
import { getReferralBenefits } from "@/lib/referrals";
import { NextResponse } from "next/server";
import { getRequestCompanyId } from "@/lib/super-admin-company";
import { isSuperAdminEmail } from "@/lib/super-admin";
import { getCompanyContactCompliance } from "@/lib/company-contact-compliance";

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });

  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const companyId = getRequestCompanyId(request, session.user);
  const status = await getSubscriptionStatus(companyId);
  const contactCompliance = await getCompanyContactCompliance(companyId);
  const isSuperAdmin = isSuperAdminEmail(session.user.email);
  const referralBenefits =
    (session.user.role === "ADMIN" || isSuperAdmin) && companyId
      ? await getReferralBenefits(companyId)
      : null;

  return NextResponse.json({
    ...status,
    ...contactCompliance,
    trialDurationDays: TRIAL_DURATION_DAYS,
    planDurationDays: PLAN_DURATION_DAYS,
    planPriceMzn: PLAN_PRICE_MZN,
    ...(referralBenefits ?? {}),
  });
}
