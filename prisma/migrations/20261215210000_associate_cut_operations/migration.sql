ALTER TABLE "CutNotice"
ADD COLUMN "contractId" TEXT,
ADD COLUMN "meterId" TEXT;

UPDATE "CutNotice" AS notice
SET
  "contractId" = meter_match."contractId",
  "meterId" = meter_match."id"
FROM LATERAL (
  SELECT meter."id", meter."contractId"
  FROM "meters" AS meter
  JOIN "contracts" AS contract ON contract."id" = meter."contractId"
  WHERE contract."clientId" = notice."clientId"
    AND meter."companyId" = notice."companyId"
  ORDER BY meter."isCurrentMeter" DESC,
           CASE WHEN meter."status" = 'ACTIVE' THEN 0 ELSE 1 END,
           meter."installationDate" DESC
  LIMIT 1
) AS meter_match
WHERE notice."contractId" IS NULL;

ALTER TABLE "CutNotice"
ALTER COLUMN "contractId" SET NOT NULL,
ALTER COLUMN "meterId" SET NOT NULL;

ALTER TABLE "CutOrder"
ADD COLUMN "contractId" TEXT;

UPDATE "CutOrder" AS cut_order
SET "contractId" = meter."contractId"
FROM "meters" AS meter
WHERE meter."id" = cut_order."meterId"
  AND cut_order."contractId" IS NULL;

ALTER TABLE "CutOrder"
ALTER COLUMN "contractId" SET NOT NULL;

CREATE INDEX "CutNotice_contractId_idx" ON "CutNotice"("contractId");
CREATE INDEX "CutNotice_meterId_idx" ON "CutNotice"("meterId");
CREATE INDEX "CutOrder_contractId_idx" ON "CutOrder"("contractId");

ALTER TABLE "CutNotice"
ADD CONSTRAINT "CutNotice_contractId_fkey"
FOREIGN KEY ("contractId") REFERENCES "contracts"("id") ON DELETE CASCADE ON UPDATE CASCADE,
ADD CONSTRAINT "CutNotice_meterId_fkey"
FOREIGN KEY ("meterId") REFERENCES "meters"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CutOrder"
ADD CONSTRAINT "CutOrder_contractId_fkey"
FOREIGN KEY ("contractId") REFERENCES "contracts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
