import { Prisma } from "@prisma/client";

export const DUPLICATE_CLIENT_EMAIL_ERROR =
  "Este email já está associado a outro cliente desta empresa.";

export function isDuplicateClientEmailError(error: unknown) {
  if (
    !(error instanceof Prisma.PrismaClientKnownRequestError) ||
    error.code !== "P2002"
  ) {
    return false;
  }

  const target = error.meta?.target;
  if (Array.isArray(target)) {
    return target.includes("companyId") && target.includes("email");
  }

  return (
    typeof target === "string" &&
    target.toLowerCase().includes("companyid") &&
    target.toLowerCase().includes("email")
  );
}
