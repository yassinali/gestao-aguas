ALTER TABLE "invoices"
ADD COLUMN "cancellationReason" TEXT,
ADD COLUMN "canceledAt" TIMESTAMP(3);
