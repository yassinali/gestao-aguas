BEGIN;

ALTER TABLE "Company"
ADD COLUMN "invoiceSequence" INTEGER NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "invoices"
    GROUP BY "companyId"
    HAVING COUNT(*) > 999999999
  ) THEN
    RAISE EXCEPTION 'A company has more invoices than the 9-digit numbering limit.';
  END IF;
END $$;

UPDATE "invoices"
SET "invoiceNumber" = 'MIGRATING-' || "id";

WITH numbered_invoices AS (
  SELECT
    "id",
    ROW_NUMBER() OVER (
      PARTITION BY "companyId"
      ORDER BY "issuanceDate", "createdAt", "id"
    ) AS sequence
  FROM "invoices"
)
UPDATE "invoices" AS invoice
SET "invoiceNumber" = LPAD(numbered_invoices.sequence::text, 9, '0')
FROM numbered_invoices
WHERE invoice."id" = numbered_invoices."id";

UPDATE "Company" AS company
SET "invoiceSequence" = (
  SELECT COUNT(*)::INTEGER
  FROM "invoices" AS invoice
  WHERE invoice."companyId" = company."id"
);

ALTER TABLE "invoices"
ADD CONSTRAINT "invoices_invoiceNumber_format_check"
CHECK ("invoiceNumber" ~ '^[0-9]{1,9}$');

ALTER TABLE "Company"
ADD CONSTRAINT "Company_invoiceSequence_range_check"
CHECK ("invoiceSequence" BETWEEN 0 AND 999999999);

COMMIT;
