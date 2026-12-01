import { prisma } from "@/lib/prisma";

export type AuthOtpSettings = {
  loginOtpRequired: boolean;
  registrationOtpRequired: boolean;
};

const DEFAULT_AUTH_OTP_SETTINGS: AuthOtpSettings = {
  loginOtpRequired: true,
  registrationOtpRequired: true,
};

export async function getAuthOtpSettings(): Promise<AuthOtpSettings> {
  const settings = await prisma.authOtpSettings.findUnique({
    where: { id: "global" },
    select: {
      loginOtpRequired: true,
      registrationOtpRequired: true,
    },
  });

  return settings ?? DEFAULT_AUTH_OTP_SETTINGS;
}
