import { createHash } from "node:crypto"

export const OTP_LOGIN_COOKIE = "otp-login-ticket"

export function hashOtpLoginTicket(ticket: string) {
  return createHash("sha256").update(ticket).digest("hex")
}

export function getOtpLoginTicket(headers: Headers) {
  const cookie = headers
    .get("cookie")
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${OTP_LOGIN_COOKIE}=`))

  return cookie?.slice(`${OTP_LOGIN_COOKIE}=`.length) ?? null
}
