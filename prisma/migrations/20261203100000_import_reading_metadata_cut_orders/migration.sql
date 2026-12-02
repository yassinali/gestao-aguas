CREATE TYPE "CutNoticeSource" AS ENUM ('AUTOMATIC', 'EXCEL_IMPORT');

ALTER TABLE "CutNotice"
ADD COLUMN "source" "CutNoticeSource" NOT NULL DEFAULT 'AUTOMATIC',
ADD COLUMN "message" TEXT;

ALTER TABLE "readings"
ADD COLUMN "isInitialReading" BOOLEAN NOT NULL DEFAULT false;

CREATE TYPE "CutOrderStatus" AS ENUM ('PENDING', 'COMPLETED', 'CANCELED');

CREATE TABLE "CutOrder" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "meterId" TEXT NOT NULL,
    "cycleKey" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "status" "CutOrderStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CutOrder_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CutOrder_companyId_meterId_cycleKey_key"
ON "CutOrder"("companyId", "meterId", "cycleKey");
CREATE INDEX "CutOrder_companyId_status_createdAt_idx"
ON "CutOrder"("companyId", "status", "createdAt");
CREATE INDEX "CutOrder_clientId_status_idx"
ON "CutOrder"("clientId", "status");

ALTER TABLE "CutOrder"
ADD CONSTRAINT "CutOrder_companyId_fkey"
FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CutOrder"
ADD CONSTRAINT "CutOrder_clientId_fkey"
FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CutOrder"
ADD CONSTRAINT "CutOrder_meterId_fkey"
FOREIGN KEY ("meterId") REFERENCES "meters"("id") ON DELETE CASCADE ON UPDATE CASCADE;
