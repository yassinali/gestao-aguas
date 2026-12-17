import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCompanyContactCompliance } from "@/lib/company-contact-compliance";

export const TRIAL_DURATION_DAYS = 15;
export const PLAN_DURATION_DAYS = 30;

export function getSubscriptionPlanType(
  trialEndsAt: Date | null,
  paidUntil: Date | null,
) {
  if (paidUntil) return "paid" as const;
  if (trialEndsAt) return "trial" as const;
  return "unlimited" as const;
}

export function getSubscriptionExpiry(trialEndsAt: Date | null, paidUntil: Date | null) {
  if (!trialEndsAt) return paidUntil;
  if (!paidUntil) return trialEndsAt;
  return trialEndsAt > paidUntil ? trialEndsAt : paidUntil;
}

export async function getSubscriptionStatus(companyId: string | null | undefined) {
  if (!companyId) {
    return {
      active: false,
      requiresOnboarding: true,
      expiresAt: null,
      companyName: null,
      planType: null,
      settingsOnboardingCompleted: false,
    };
  }

  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: {
      name: true,
      trialEndsAt: true,
      paidUntil: true,
      planPriceMzn: true,
      settingsOnboardingCompleted: true,
    },
  });

  if (!company) {
    return {
      active: false,
      requiresOnboarding: true,
      expiresAt: null,
      companyName: null,
      planPriceMzn: null,
      planType: null,
      settingsOnboardingCompleted: false,
    };
  }

  const expiresAt = getSubscriptionExpiry(company.trialEndsAt, company.paidUntil);
  const planType = getSubscriptionPlanType(company.trialEndsAt, company.paidUntil);

  return {
    active: !expiresAt || expiresAt.getTime() > Date.now(),
    requiresOnboarding: false,
    expiresAt,
    companyName: company.name,
    planPriceMzn: Number(company.planPriceMzn),
    planType,
    settingsOnboardingCompleted: company.settingsOnboardingCompleted,
  };
}

export async function subscriptionWriteGuard(
  companyId: string | null | undefined,
  bypassSubscription = false,
  bypassContactCorrection = false,
) {
  const status = await getSubscriptionStatus(companyId);

  if (!status.requiresOnboarding && !status.active) {
    return NextResponse.json(
      {
        error: "O plano expirou. Renove o plano para voltar a efectuar alterações.",
        code: "SUBSCRIPTION_EXPIRED",
      },
      { status: 403 },
    );
  }

  if (!bypassContactCorrection && !bypassSubscription) {
    const contactCompliance = await getCompanyContactCompliance(companyId ?? null);
    if (contactCompliance.contactCorrectionRequired) {
      return NextResponse.json(
        {
          error: "Corrija o NUIT e o telefone da empresa antes de continuar.",
          code: "CONTACT_CORRECTION_REQUIRED",
          deadline: contactCompliance.contactCorrectionDeadline,
        },
        { status: 403 },
      );
    }
  }

  if (bypassSubscription) return null;

  if (!status.requiresOnboarding && !status.settingsOnboardingCompleted) {
    return NextResponse.json(
      {
        error: "Conclua todas as secções das definições da empresa antes de continuar.",
        code: "SETTINGS_ONBOARDING_REQUIRED",
      },
      { status: 403 },
    );
  }

  if (status.active) return null;

  return NextResponse.json(
    {
      error: status.requiresOnboarding
        ? "Complete o registo da empresa antes de continuar."
        : "O período de teste terminou. Active o plano para voltar a efectuar alterações.",
      code: status.requiresOnboarding ? "ONBOARDING_REQUIRED" : "SUBSCRIPTION_EXPIRED",
    },
    { status: 403 },
  );
}
