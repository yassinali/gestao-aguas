import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  isValidMozambiquePhone,
  isValidMozambiqueTaxId,
} from "@/lib/mozambique-contact";

const CORRECTION_PERIOD_MS = 3 * 24 * 60 * 60 * 1000;

export async function getCompanyContactCompliance(companyId: string | null) {
  if (!companyId) {
    return { contactCorrectionRequired: false, contactCorrectionDeadline: null };
  }

  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: { taxId: true, phone: true, contactInvalidSince: true },
  });
  if (!company) {
    return { contactCorrectionRequired: false, contactCorrectionDeadline: null };
  }

  const isContactValid =
    isValidMozambiqueTaxId(company.taxId) &&
    isValidMozambiquePhone(company.phone);

  if (isContactValid) {
    if (company.contactInvalidSince) {
      await prisma.company.updateMany({
        where: { id: companyId, contactInvalidSince: { not: null } },
        data: { contactInvalidSince: null },
      });
    }
    return { contactCorrectionRequired: false, contactCorrectionDeadline: null };
  }

  let invalidSince = company.contactInvalidSince;
  if (!invalidSince) {
    const detectedAt = new Date();
    await prisma.company.updateMany({
      where: { id: companyId, contactInvalidSince: null },
      data: { contactInvalidSince: detectedAt },
    });
    const updatedCompany = await prisma.company.findUnique({
      where: { id: companyId },
      select: { contactInvalidSince: true },
    });
    invalidSince = updatedCompany?.contactInvalidSince ?? detectedAt;
  }

  return {
    contactCorrectionRequired: true,
    contactCorrectionDeadline: new Date(invalidSince.getTime() + CORRECTION_PERIOD_MS),
  };
}

export async function deleteCompanyIfContactCorrectionExpired(
  companyId: string,
  now = new Date(),
): Promise<boolean> {
  const cutoff = new Date(now.getTime() - CORRECTION_PERIOD_MS);

  return prisma.$transaction(
    async (transaction) => {
      const company = await transaction.company.findUnique({
        where: { id: companyId },
        select: { taxId: true, phone: true, contactInvalidSince: true },
      });
      if (!company) return false;

      const isContactValid =
        isValidMozambiqueTaxId(company.taxId) &&
        isValidMozambiquePhone(company.phone);
      if (isContactValid) {
        if (company.contactInvalidSince) {
          await transaction.company.update({
            where: { id: companyId },
            data: { contactInvalidSince: null },
          });
        }
        return false;
      }

      if (!company.contactInvalidSince || company.contactInvalidSince > cutoff) {
        return false;
      }

      const users = await transaction.user.findMany({
        where: { companyId },
        select: { id: true },
      });
      const userIds = users.map(({ id }) => id);

      await transaction.log.deleteMany({ where: { companyId } });
      if (userIds.length > 0) {
        await transaction.log.deleteMany({ where: { userId: { in: userIds } } });
      }

      await transaction.company.delete({ where: { id: companyId } });
      if (userIds.length > 0) {
        await transaction.user.deleteMany({ where: { id: { in: userIds } } });
      }

      return true;
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
}
