ALTER TABLE "Company"
ADD COLUMN "settingsOnboardingCompleted" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "settingsOnboardingStep" INTEGER NOT NULL DEFAULT 0;
