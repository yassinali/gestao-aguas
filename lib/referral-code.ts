import { randomBytes } from "node:crypto";

export function generateReferralCode() {
  return `${randomBytes(8).toString("hex").toUpperCase()}`;
}
