import { prisma } from "@/lib/prisma";
import { deleteCompanyIfContactCorrectionExpired } from "@/lib/company-contact-compliance";
import {
  isValidMozambiquePhone,
  isValidMozambiqueTaxId,
} from "@/lib/mozambique-contact";

export async function runCompanyContactExpiration() {
  const now = new Date();
  const uncheckedCompanies = await prisma.company.findMany({
    where: { contactInvalidSince: null },
    select: { id: true, taxId: true, phone: true },
  });

  for (const company of uncheckedCompanies) {
    if (
      !isValidMozambiqueTaxId(company.taxId) ||
      !isValidMozambiquePhone(company.phone)
    ) {
      await prisma.company.updateMany({
        where: { id: company.id, contactInvalidSince: null },
        data: { contactInvalidSince: now },
      });
    }
  }

  const cutoff = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000);
  const companies = await prisma.company.findMany({
    where: { contactInvalidSince: { lte: cutoff } },
    select: { id: true },
  });

  let deletedCompanies = 0;
  let failures = 0;
  for (const { id } of companies) {
    try {
      if (await deleteCompanyIfContactCorrectionExpired(id)) {
        deletedCompanies += 1;
      }
    } catch (error) {
      failures += 1;
      console.error(
        `Erro ao eliminar a empresa ${id} após prazo de correcção:`,
        error,
      );
    }
  }

  return { deletedCompanies, failures };
}
