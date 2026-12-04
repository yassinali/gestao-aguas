UPDATE "Company"
SET "cutNoticeMinOverdueDays" = 60
WHERE "cutNoticeMinOverdueDays" IS NULL;

ALTER TABLE "Company"
ALTER COLUMN "cutNoticeMinOverdueDays" SET DEFAULT 60,
ALTER COLUMN "cutNoticeMinOverdueDays" SET NOT NULL,
ADD COLUMN "cutOrderDelayDays" INTEGER NOT NULL DEFAULT 30;
