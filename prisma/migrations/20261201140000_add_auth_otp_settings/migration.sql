CREATE TABLE "auth_otp_settings" (
    "id" TEXT NOT NULL DEFAULT 'global',
    "loginOtpRequired" BOOLEAN NOT NULL DEFAULT true,
    "registrationOtpRequired" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "auth_otp_settings_pkey" PRIMARY KEY ("id")
);
