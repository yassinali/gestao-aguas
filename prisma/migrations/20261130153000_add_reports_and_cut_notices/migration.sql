CREATE TYPE "CutNoticeStatus" AS ENUM ('PENDING', 'DELIVERED', 'RESOLVED');

ALTER TABLE "Company"
ADD COLUMN "cutNoticeMinOverdueDays" INTEGER,
ADD COLUMN "cutNoticeMinimumDebt" DECIMAL(12,2),
ADD COLUMN "cutNoticeSettingsCompletedAt" TIMESTAMP(3);

CREATE TABLE "CutNotice" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "cycleKey" TEXT NOT NULL,
    "debtAmount" DECIMAL(12,2) NOT NULL,
    "overdueInvoiceCount" INTEGER NOT NULL,
    "overdueDays" INTEGER NOT NULL,
    "status" "CutNoticeStatus" NOT NULL DEFAULT 'PENDING',
    "deliveredAt" TIMESTAMP(3),
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CutNotice_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CutNotice_companyId_clientId_cycleKey_key"
ON "CutNotice"("companyId", "clientId", "cycleKey");
CREATE INDEX "CutNotice_companyId_status_createdAt_idx"
ON "CutNotice"("companyId", "status", "createdAt");
CREATE INDEX "CutNotice_clientId_status_idx"
ON "CutNotice"("clientId", "status");

ALTER TABLE "CutNotice"
ADD CONSTRAINT "CutNotice_companyId_fkey"
FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CutNotice"
ADD CONSTRAINT "CutNotice_clientId_fkey"
FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;
