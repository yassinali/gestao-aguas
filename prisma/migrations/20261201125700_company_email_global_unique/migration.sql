DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "Company"
    GROUP BY lower(btrim("email"))
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION
      'Duplicate company email addresses exist. Resolve them before applying this migration.';
  END IF;
END $$;

UPDATE "Company"
SET "email" = lower(btrim("email"));

CREATE UNIQUE INDEX "Company_email_key" ON "Company"("email");
