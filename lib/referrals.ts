import { prisma } from "@/lib/prisma";
import { PLAN_PRICE_MZN } from "@/lib/subscription";

export { generateReferralCode } from "@/lib/referral-code";

export const REFERRAL_DISCOUNT_PER_PAID_COMPANY = 2;
export const MAX_REFERRAL_DISCOUNT_PERCENTAGE = 15;

export function getReferralDiscountPercentage(qualifiedReferralCount: number) {
  return Math.min(
    qualifiedReferralCount * REFERRAL_DISCOUNT_PER_PAID_COMPANY,
    MAX_REFERRAL_DISCOUNT_PERCENTAGE,
  );
}

export function getReferralPricing(qualifiedReferralCount: number) {
  const discountPercentage = getReferralDiscountPercentage(qualifiedReferralCount);
  const discountAmountMzn = (PLAN_PRICE_MZN * discountPercentage) / 100;

  return {
    qualifiedReferralCount,
    planPriceMzn: PLAN_PRICE_MZN,
    discountPercentage,
    discountAmountMzn,
    discountedPriceMzn: PLAN_PRICE_MZN - discountAmountMzn,
  };
}

export async function getReferralBenefits(companyId: string) {
  const qualifiedReferralCount = await prisma.company.count({
    where: {
      referredByCompanyId: companyId,
      paidUntil: { not: null },
    },
  });

  return getReferralPricing(qualifiedReferralCount);
}

export async function getReferralDashboard(companyId: string) {
  const [company, referralCount, qualifiedReferralCount] = await Promise.all([
    prisma.company.findUnique({
      where: { id: companyId },
      select: { referralCode: true },
    }),
    prisma.company.count({ where: { referredByCompanyId: companyId } }),
    prisma.company.count({
      where: { referredByCompanyId: companyId, paidUntil: { not: null } },
    }),
  ]);

  if (!company) return null;

  const pricing = getReferralPricing(qualifiedReferralCount);

  return {
    referralCode: company.referralCode,
    referralCount,
    ...pricing,
    discountPerPaidCompanyPercentage: REFERRAL_DISCOUNT_PER_PAID_COMPANY,
    maxDiscountPercentage: MAX_REFERRAL_DISCOUNT_PERCENTAGE,
  };
}
