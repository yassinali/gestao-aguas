import { Prisma } from "@prisma/client";

const MAX_INVOICE_SEQUENCE = 999_999_999;

type InvoiceNumberTransaction = Pick<Prisma.TransactionClient, "company">;

export async function nextInvoiceNumber(
  transaction: InvoiceNumberTransaction,
  companyId: string,
) {
  const updated = await transaction.company.updateMany({
    where: {
      id: companyId,
      invoiceSequence: { lt: MAX_INVOICE_SEQUENCE },
    },
    data: { invoiceSequence: { increment: 1 } },
  });

  if (updated.count !== 1) {
    throw new Error("Não foi possível reservar um número de factura de 9 dígitos.");
  }

  const company = await transaction.company.findUniqueOrThrow({
    where: { id: companyId },
    select: { invoiceSequence: true },
  });

  return String(company.invoiceSequence).padStart(9, "0");
}
