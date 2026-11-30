import { auth } from "@/lib/auth";
import {
  getSubscriptionStatus,
  PLAN_DURATION_DAYS,
  PLAN_PRICE_MZN,
  TRIAL_DURATION_DAYS,
} from "@/lib/subscription";
import { getReferralBenefits } from "@/lib/referrals";
import { NextResponse } from "next/server";

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });

  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const status = await getSubscriptionStatus(session.user.companyId);
  const referralBenefits =
    session.user.role === "ADMIN" && session.user.companyId
      ? await getReferralBenefits(session.user.companyId)
      : null;

  return NextResponse.json({
    ...status,
    trialDurationDays: TRIAL_DURATION_DAYS,
    planDurationDays: PLAN_DURATION_DAYS,
    planPriceMzn: PLAN_PRICE_MZN,
    ...(referralBenefits ?? {}),
  });
}
