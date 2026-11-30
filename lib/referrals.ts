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
  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: {
      referralCode: true,
      referredCompanies: {
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          name: true,
          createdAt: true,
          trialEndsAt: true,
          paidUntil: true,
        },
      },
    },
  });

  if (!company) return null;

  const referrals = company.referredCompanies.map((referral) => ({
    ...referral,
    countsForDiscount: referral.paidUntil !== null,
  }));
  const pricing = getReferralPricing(
    referrals.filter((referral) => referral.countsForDiscount).length,
  );

  return {
    referralCode: company.referralCode,
    referralCount: referrals.length,
    ...pricing,
    discountPerPaidCompanyPercentage: REFERRAL_DISCOUNT_PER_PAID_COMPANY,
    maxDiscountPercentage: MAX_REFERRAL_DISCOUNT_PERCENTAGE,
    referrals,
  };
}
