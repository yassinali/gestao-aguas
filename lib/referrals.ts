import { prisma } from "@/lib/prisma";
import { getSignupPlanPricing } from "@/lib/plan-pricing";

export { generateReferralCode } from "@/lib/referral-code";

export const REFERRAL_DISCOUNT_PER_PAID_COMPANY = 2;
export const MAX_REFERRAL_DISCOUNT_PERCENTAGE = 15;

export function getReferralDiscountPercentage(qualifiedReferralCount: number) {
  return Math.min(
    qualifiedReferralCount * REFERRAL_DISCOUNT_PER_PAID_COMPANY,
    MAX_REFERRAL_DISCOUNT_PERCENTAGE,
  );
}

export function getReferralPricing(
  qualifiedReferralCount: number,
  planPriceMzn: number,
) {
  const discountPercentage = getReferralDiscountPercentage(qualifiedReferralCount);
  const discountAmountMzn = (planPriceMzn * discountPercentage) / 100;

  return {
    qualifiedReferralCount,
    planPriceMzn,
    discountPercentage,
    discountAmountMzn,
    discountedPriceMzn: planPriceMzn - discountAmountMzn,
  };
}

export async function getReferralBenefits(companyId: string) {
  const [company, qualifiedReferralCount] = await Promise.all([
    prisma.company.findUnique({
      where: { id: companyId },
      select: { planPriceMzn: true },
    }),
    prisma.company.count({
      where: {
        referredByCompanyId: companyId,
        paidUntil: { not: null },
      },
    }),
  ]);
  if (!company) return null;

  return getReferralPricing(
    qualifiedReferralCount,
    Number(company.planPriceMzn),
  );
}

export async function getReferralDashboard(companyId: string) {
  const [company, referralCount, qualifiedReferralCount, signupPricing] = await Promise.all([
    prisma.company.findUnique({
      where: { id: companyId },
      select: { referralCode: true, planPriceMzn: true },
    }),
    prisma.company.count({ where: { referredByCompanyId: companyId } }),
    prisma.company.count({
      where: { referredByCompanyId: companyId, paidUntil: { not: null } },
    }),
    getSignupPlanPricing(),
  ]);

  if (!company) return null;

  const pricing = getReferralPricing(
    qualifiedReferralCount,
    Number(company.planPriceMzn),
  );

  return {
    referralCode: company.referralCode,
    referralCount,
    signupPlanPriceMzn: signupPricing.planPriceMzn,
    signupPromoPriceMzn: signupPricing.promoPriceMzn,
    signupPromoRegistrationsRemaining:
      signupPricing.promoRegistrationsRemaining,
    signupPromoEndsAt: signupPricing.promoEndsAt,
    ...pricing,
    discountPerPaidCompanyPercentage: REFERRAL_DISCOUNT_PER_PAID_COMPANY,
    maxDiscountPercentage: MAX_REFERRAL_DISCOUNT_PERCENTAGE,
  };
}
