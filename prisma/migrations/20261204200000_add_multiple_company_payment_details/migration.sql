ALTER TABLE "Company"
ADD COLUMN "bankAccounts" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN "emolaNumbers" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "mpesaNumbers" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

UPDATE "Company"
SET
  "bankAccounts" = CASE
    WHEN NULLIF(BTRIM("bankName"), '') IS NOT NULL
      OR NULLIF(BTRIM("bankAccount"), '') IS NOT NULL
      OR NULLIF(BTRIM("bankCode"), '') IS NOT NULL
    THEN jsonb_build_array(jsonb_build_object(
      'bankName', COALESCE("bankName", ''),
      'bankAccount', COALESCE("bankAccount", ''),
      'bankCode', COALESCE("bankCode", '')
    ))
    ELSE '[]'::jsonb
  END,
  "emolaNumbers" = CASE
    WHEN NULLIF(BTRIM("emolaNumber"), '') IS NOT NULL
    THEN ARRAY[BTRIM("emolaNumber")]
    ELSE ARRAY[]::TEXT[]
  END,
  "mpesaNumbers" = CASE
    WHEN NULLIF(BTRIM("mpesaNumber"), '') IS NOT NULL
    THEN ARRAY[BTRIM("mpesaNumber")]
    ELSE ARRAY[]::TEXT[]
  END;
