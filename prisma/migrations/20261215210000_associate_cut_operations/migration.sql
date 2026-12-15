BEGIN;

ALTER TABLE "CutNotice"
ADD COLUMN IF NOT EXISTS "contractId" TEXT,
ADD COLUMN IF NOT EXISTS "meterId" TEXT;

UPDATE "CutNotice" AS notice
SET
  "contractId" = meter_match."contractId",
  "meterId" = meter_match."id"
FROM LATERAL (
  SELECT meter."id", meter."contractId"
  FROM "meters" AS meter
  JOIN "contracts" AS contract ON contract."id" = meter."contractId"
  LEFT JOIN "invoices" AS invoice
    ON invoice."id" = notice."cycleKey"
   AND invoice."companyId" = notice."companyId"
   AND invoice."clientId" = notice."clientId"
  WHERE contract."clientId" = notice."clientId"
    AND contract."companyId" = notice."companyId"
    AND meter."companyId" = notice."companyId"
  ORDER BY CASE WHEN invoice."meterId" = meter."id" THEN 0 ELSE 1 END,
           meter."isCurrentMeter" DESC,
           CASE WHEN meter."status" = 'ACTIVE' THEN 0 ELSE 1 END,
           meter."installationDate" DESC
  LIMIT 1
) AS meter_match
WHERE notice."contractId" IS NULL
   OR notice."meterId" IS NULL;

ALTER TABLE "CutOrder"
ADD COLUMN IF NOT EXISTS "contractId" TEXT;

UPDATE "CutOrder" AS cut_order
SET "contractId" = meter."contractId"
FROM "meters" AS meter
WHERE meter."id" = cut_order."meterId"
  AND cut_order."contractId" IS NULL;

ALTER TABLE "CutOrder"
ALTER COLUMN "contractId" SET NOT NULL;

CREATE INDEX IF NOT EXISTS "CutNotice_contractId_idx" ON "CutNotice"("contractId");
CREATE INDEX IF NOT EXISTS "CutNotice_meterId_idx" ON "CutNotice"("meterId");
CREATE INDEX IF NOT EXISTS "CutOrder_contractId_idx" ON "CutOrder"("contractId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'CutNotice_contractId_fkey'
      AND conrelid = '"CutNotice"'::regclass
  ) THEN
    ALTER TABLE "CutNotice"
    ADD CONSTRAINT "CutNotice_contractId_fkey"
    FOREIGN KEY ("contractId") REFERENCES "contracts"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'CutNotice_meterId_fkey'
      AND conrelid = '"CutNotice"'::regclass
  ) THEN
    ALTER TABLE "CutNotice"
    ADD CONSTRAINT "CutNotice_meterId_fkey"
    FOREIGN KEY ("meterId") REFERENCES "meters"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'CutOrder_contractId_fkey'
      AND conrelid = '"CutOrder"'::regclass
  ) THEN
    ALTER TABLE "CutOrder"
    ADD CONSTRAINT "CutOrder_contractId_fkey"
    FOREIGN KEY ("contractId") REFERENCES "contracts"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
