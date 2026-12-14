CREATE TYPE "CompanySubscriptionNoticeStage" AS ENUM (
  'REMAINING_25_PERCENT',
  'REMAINING_10_PERCENT',
  'REMAINING_5_PERCENT',
  'FINAL_PLAN_DAY',
  'PENULTIMATE_DELETION_DAY',
  'FINAL_DELETION_DAY'
);

CREATE TABLE "CompanySubscriptionNotice" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "stage" "CompanySubscriptionNoticeStage" NOT NULL,
  "recipient" TEXT NOT NULL,
  "sentAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "CompanySubscriptionNotice_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CompanySubscriptionNotice_dedupe_key"
ON "CompanySubscriptionNotice"("companyId", "expiresAt", "stage", "recipient");

CREATE INDEX "CompanySubscriptionNotice_expiresAt_stage_idx"
ON "CompanySubscriptionNotice"("expiresAt", "stage");

ALTER TABLE "CompanySubscriptionNotice"
ADD CONSTRAINT "CompanySubscriptionNotice_companyId_fkey"
FOREIGN KEY ("companyId") REFERENCES "Company"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
