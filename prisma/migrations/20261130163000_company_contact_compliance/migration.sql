ALTER TABLE "Company"
ADD COLUMN IF NOT EXISTS "contactInvalidSince" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "Company_contactInvalidSince_idx"
ON "Company"("contactInvalidSince");
