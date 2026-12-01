import { Prisma } from "@prisma/client"

export const DUPLICATE_COMPANY_EMAIL_ERROR =
  "Este e-mail já está associado a outra empresa."

export function isDuplicateCompanyEmailError(error: unknown) {
  if (
    !(error instanceof Prisma.PrismaClientKnownRequestError) ||
    error.code !== "P2002"
  ) {
    return false
  }

  const target = error.meta?.target
  if (Array.isArray(target)) {
    return target.some((field) => String(field).toLowerCase().includes("email"))
  }

  return typeof target === "string" && target.toLowerCase().includes("email")
}
