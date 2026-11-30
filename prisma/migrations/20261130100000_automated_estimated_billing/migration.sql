ALTER TABLE "Company"
ADD COLUMN "enableEstimatedInvoices" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "billingDay" INTEGER NOT NULL DEFAULT 27,
ADD COLUMN "estimatedInvoiceSampleSize" INTEGER NOT NULL DEFAULT 4,
ADD COLUMN "lateFeePercentage" DECIMAL(5, 2) NOT NULL DEFAULT 0;

ALTER TABLE "invoices"
ADD COLUMN "isEstimated" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "estimatedForPeriod" TIMESTAMP(3),
ADD COLUMN "lateFeeAmount" DECIMAL(12, 2) NOT NULL DEFAULT 0,
ADD COLUMN "lateFeeAppliedAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "invoices_meterId_estimatedForPeriod_key"
ON "invoices"("meterId", "estimatedForPeriod");
