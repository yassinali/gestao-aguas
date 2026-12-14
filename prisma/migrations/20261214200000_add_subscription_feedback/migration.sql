CREATE TYPE "CompanySubscriptionPlanType" AS ENUM ('TRIAL', 'PAID');

CREATE TABLE "CompanySubscriptionFeedbackRequest" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "companyName" TEXT NOT NULL,
  "recipientEmail" TEXT NOT NULL,
  "recipientName" TEXT NOT NULL,
  "planType" "CompanySubscriptionPlanType" NOT NULL,
  "planExpiresAt" TIMESTAMP(3) NOT NULL,
  "token" TEXT NOT NULL,
  "rating" INTEGER,
  "response" TEXT,
  "submittedAt" TIMESTAMP(3),
  "emailSentAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "CompanySubscriptionFeedbackRequest_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CompanySubscriptionFeedbackRequest_token_key"
ON "CompanySubscriptionFeedbackRequest"("token");

CREATE UNIQUE INDEX "CompanySubscriptionFeedbackRequest_invitation_key"
ON "CompanySubscriptionFeedbackRequest"("companyId", "planExpiresAt", "recipientEmail");

CREATE INDEX "CompanySubscriptionFeedbackRequest_submittedAt_emailSentAt_idx"
ON "CompanySubscriptionFeedbackRequest"("submittedAt", "emailSentAt");

ALTER TABLE "CompanySubscriptionFeedbackRequest"
ADD CONSTRAINT "CompanySubscriptionFeedbackRequest_companyId_fkey"
FOREIGN KEY ("companyId") REFERENCES "Company"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
