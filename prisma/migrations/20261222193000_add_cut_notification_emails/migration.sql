ALTER TABLE "PlatformPlanSettings"
ADD COLUMN "cutEmailStartMinute" INTEGER NOT NULL DEFAULT 1320,
ADD COLUMN "cutEmailEndMinute" INTEGER NOT NULL DEFAULT 1430,
ADD COLUMN "cutEmailDelaySeconds" INTEGER NOT NULL DEFAULT 2;

ALTER TABLE "Company"
ADD COLUMN "emailCutNotices" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "emailCutOrders" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "CutNotice"
ADD COLUMN "emailClaimedAt" TIMESTAMP(3),
ADD COLUMN "emailSentAt" TIMESTAMP(3);

ALTER TABLE "CutOrder"
ADD COLUMN "emailClaimedAt" TIMESTAMP(3),
ADD COLUMN "emailSentAt" TIMESTAMP(3);

CREATE INDEX "CutNotice_companyId_emailSentAt_createdAt_idx"
ON "CutNotice"("companyId", "emailSentAt", "createdAt");

CREATE INDEX "CutOrder_companyId_emailSentAt_createdAt_idx"
ON "CutOrder"("companyId", "emailSentAt", "createdAt");
