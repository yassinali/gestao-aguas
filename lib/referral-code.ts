import { randomBytes } from "node:crypto";

export function generateReferralCode() {
  return `AGUA-${randomBytes(8).toString("hex").toUpperCase()}`;
}
