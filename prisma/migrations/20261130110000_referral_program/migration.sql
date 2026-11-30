ALTER TABLE "Company"
ADD COLUMN "referralCode" TEXT,
ADD COLUMN "referredByCompanyId" TEXT;

UPDATE "Company"
SET "referralCode" = 'AGUA-' || upper(substr(md5("id"), 1, 16))
WHERE "referralCode" IS NULL;

ALTER TABLE "Company"
ALTER COLUMN "referralCode" SET NOT NULL;

CREATE UNIQUE INDEX "Company_referralCode_key"
ON "Company"("referralCode");

CREATE INDEX "Company_referredByCompanyId_idx"
ON "Company"("referredByCompanyId");

ALTER TABLE "Company"
ADD CONSTRAINT "Company_referredByCompanyId_fkey"
FOREIGN KEY ("referredByCompanyId") REFERENCES "Company"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
