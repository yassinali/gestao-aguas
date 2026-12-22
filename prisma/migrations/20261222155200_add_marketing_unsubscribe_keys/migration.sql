ALTER TABLE "user"
ALTER COLUMN "marketingEmailOptIn" SET DEFAULT true;

CREATE TABLE "MarketingUnsubscribeKey" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "usedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MarketingUnsubscribeKey_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "MarketingUnsubscribeKey_userId_idx"
ON "MarketingUnsubscribeKey"("userId");

CREATE INDEX "MarketingUnsubscribeKey_usedAt_idx"
ON "MarketingUnsubscribeKey"("usedAt");

CREATE INDEX "MarketingUnsubscribeKey_expiresAt_idx"
ON "MarketingUnsubscribeKey"("expiresAt");

ALTER TABLE "MarketingUnsubscribeKey"
ADD CONSTRAINT "MarketingUnsubscribeKey_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "user"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
