import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

const GLOBAL_PLAN_SETTINGS_ID = "global";

export async function getPlanPricingSettings() {
  const settings = await prisma.platformPlanSettings.findUnique({
    where: { id: GLOBAL_PLAN_SETTINGS_ID },
  });
  if (!settings) {
    throw new Error("As definições globais de preços ainda não foram inicializadas.");
  }
  return settings;
}

export async function getTrialDurationDays() {
  return (await getPlanPricingSettings()).trialDurationDays;
}

export async function getSignupPlanPricing(now = new Date()) {
  const settings = await getPlanPricingSettings();
  const promoAvailable =
    settings.promoEnabled &&
    settings.promoPriceMzn !== null &&
    settings.promoStartsAt !== null &&
    settings.promoEndsAt !== null &&
    settings.promoMaxRegistrations !== null &&
    settings.promoStartsAt <= now &&
    settings.promoEndsAt >= now &&
    settings.promoRegistrationsClaimed < settings.promoMaxRegistrations;

  return {
    planPriceMzn: Number(settings.planPriceMzn),
    promoPriceMzn: promoAvailable ? Number(settings.promoPriceMzn) : null,
    promoStartsAt: promoAvailable ? settings.promoStartsAt : null,
    promoEndsAt: promoAvailable ? settings.promoEndsAt : null,
    promoRegistrationsRemaining: promoAvailable
      ? settings.promoMaxRegistrations! - settings.promoRegistrationsClaimed
      : 0,
  };
}

export async function claimSignupPlanPrice(
  transaction: Prisma.TransactionClient,
  now: Date,
) {
  const settings = await transaction.platformPlanSettings.findUnique({
    where: { id: GLOBAL_PLAN_SETTINGS_ID },
  });
  if (!settings) {
    throw new Error("As definições globais de preços ainda não foram inicializadas.");
  }

  const promoPrice = settings.promoPriceMzn;
  const promoMaxRegistrations = settings.promoMaxRegistrations;
  if (
    !settings.promoEnabled ||
    !promoPrice ||
    !promoMaxRegistrations ||
    !settings.promoStartsAt ||
    !settings.promoEndsAt ||
    settings.promoStartsAt > now ||
    settings.promoEndsAt < now
  ) {
    return settings.planPriceMzn;
  }

  const claim = await transaction.platformPlanSettings.updateMany({
    where: {
      id: GLOBAL_PLAN_SETTINGS_ID,
      promoEnabled: true,
      promoPriceMzn: promoPrice,
      promoStartsAt: settings.promoStartsAt,
      promoEndsAt: settings.promoEndsAt,
      promoMaxRegistrations,
      promoRegistrationsClaimed: { lt: promoMaxRegistrations },
    },
    data: { promoRegistrationsClaimed: { increment: 1 } },
  });

  return claim.count === 1 ? promoPrice : settings.planPriceMzn;
}
