CREATE TYPE "PlanPriceChangeTargetMode" AS ENUM ('ALL', 'SELECTED');

ALTER TABLE "Company"
ADD COLUMN "planPriceMzn" DECIMAL(12, 2) NOT NULL DEFAULT 600;

CREATE TABLE "PlatformPlanSettings" (
    "id" TEXT NOT NULL DEFAULT 'global',
    "planPriceMzn" DECIMAL(12, 2) NOT NULL DEFAULT 600,
    "promoEnabled" BOOLEAN NOT NULL DEFAULT false,
    "promoPriceMzn" DECIMAL(12, 2),
    "promoStartsAt" TIMESTAMP(3),
    "promoEndsAt" TIMESTAMP(3),
    "promoMaxRegistrations" INTEGER,
    "promoRegistrationsClaimed" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PlatformPlanSettings_pkey" PRIMARY KEY ("id")
);

INSERT INTO "PlatformPlanSettings" ("id", "planPriceMzn", "updatedAt")
VALUES ('global', 600, CURRENT_TIMESTAMP);

CREATE TABLE "ScheduledPlanPriceChange" (
    "id" TEXT NOT NULL,
    "newPriceMzn" DECIMAL(12, 2) NOT NULL,
    "effectiveAt" TIMESTAMP(3) NOT NULL,
    "targetMode" "PlanPriceChangeTargetMode" NOT NULL,
    "targetCompanyIds" JSONB,
    "emailSubject" TEXT NOT NULL,
    "emailBody" TEXT NOT NULL,
    "emailsSent" INTEGER NOT NULL DEFAULT 0,
    "emailsSentCompanyIds" JSONB NOT NULL DEFAULT '[]',
    "notificationSentAt" TIMESTAMP(3),
    "appliedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ScheduledPlanPriceChange_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ScheduledPlanPriceChange_effectiveAt_notificationSentAt_appliedAt_idx"
ON "ScheduledPlanPriceChange"("effectiveAt", "notificationSentAt", "appliedAt");
