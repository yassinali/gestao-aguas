import { auth } from "@/lib/auth";
import {
  getSubscriptionStatus,
  PLAN_DURATION_DAYS,
} from "@/lib/subscription";
import { getReferralBenefits } from "@/lib/referrals";
import { NextResponse } from "next/server";
import { getRequestCompanyId } from "@/lib/super-admin-company";
import { isSuperAdminEmail } from "@/lib/super-admin";
import { getCompanyContactCompliance } from "@/lib/company-contact-compliance";
import { getPlanPricingSettings, getTrialDurationDays } from "@/lib/plan-pricing";
import { getSubscriptionDeletionScheduleAt } from "@/lib/subscription-notice-schedule";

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
  const defaultPricing =
    status.planPriceMzn === null || status.planPriceMzn === undefined
      ? Number((await getPlanPricingSettings()).planPriceMzn)
      : status.planPriceMzn;
  const deletionAt = status.expiresAt
    ? getSubscriptionDeletionScheduleAt(status.expiresAt)
    : null;

  return NextResponse.json({
    ...status,
    deletionAt,
    ...contactCompliance,
    trialDurationDays: await getTrialDurationDays(),
    planDurationDays: PLAN_DURATION_DAYS,
    planPriceMzn: defaultPricing,
    ...(referralBenefits ?? {}),
  });
}
