ALTER TYPE "CutNoticeStatus" ADD VALUE 'CANCELED';

ALTER TABLE "CutNotice"
ADD COLUMN "cancellationNote" TEXT,
ADD COLUMN "canceledAt" TIMESTAMP(3);

ALTER TABLE "CutOrder"
ADD COLUMN "cancellationNote" TEXT,
ADD COLUMN "canceledAt" TIMESTAMP(3);
