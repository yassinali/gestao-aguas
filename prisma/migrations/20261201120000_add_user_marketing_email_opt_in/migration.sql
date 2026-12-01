-- Adiciona opt-in de email marketing e indice composto em user
ALTER TABLE "user"
ADD COLUMN IF NOT EXISTS "marketingEmailOptIn" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS "marketingEmailOptInAt" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "marketingEmailOptOutAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "user_role_marketingEmailOptIn_emailVerified_companyId_idx"
ON "user"("role", "marketingEmailOptIn", "emailVerified", "companyId");
