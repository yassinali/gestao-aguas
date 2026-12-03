ALTER TABLE "invoices"
ADD COLUMN "billedConsumption" DECIMAL(12,3) NOT NULL DEFAULT 0,
ADD COLUMN "estimatedConsumptionApplied" DECIMAL(12,3) NOT NULL DEFAULT 0,
ADD COLUMN "consumptionCreditApplied" DECIMAL(12,3) NOT NULL DEFAULT 0,
ADD COLUMN "consumptionCreditRemaining" DECIMAL(12,3) NOT NULL DEFAULT 0;

UPDATE "invoices"
SET "billedConsumption" = "consumption";

UPDATE "readings"
SET "consumption" = "reading" - "previousReading"
WHERE "isInitialReading" = true;

CREATE TABLE "InvoiceEstimateReconciliation" (
    "id" TEXT NOT NULL,
    "actualInvoiceId" TEXT NOT NULL,
    "estimatedInvoiceId" TEXT NOT NULL,
    "estimatedConsumption" DECIMAL(12,3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvoiceEstimateReconciliation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "InvoiceEstimateReconciliation_estimatedInvoiceId_key"
ON "InvoiceEstimateReconciliation"("estimatedInvoiceId");
CREATE INDEX "InvoiceEstimateReconciliation_actualInvoiceId_idx"
ON "InvoiceEstimateReconciliation"("actualInvoiceId");

ALTER TABLE "InvoiceEstimateReconciliation"
ADD CONSTRAINT "InvoiceEstimateReconciliation_actualInvoiceId_fkey"
FOREIGN KEY ("actualInvoiceId") REFERENCES "invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "InvoiceEstimateReconciliation"
ADD CONSTRAINT "InvoiceEstimateReconciliation_estimatedInvoiceId_fkey"
FOREIGN KEY ("estimatedInvoiceId") REFERENCES "invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE;
