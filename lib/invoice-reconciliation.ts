import { Prisma } from "@prisma/client";
import { getCurrentMaputoMonth, getMaputoMonthRange } from "@/lib/maputo-month";

interface ActualReading {
  companyId: string;
  meterId: string;
  previousReading: Prisma.Decimal;
  reading: Prisma.Decimal;
  readingDate: Date;
}

export async function reconcileInvoiceConsumption(
  transaction: Prisma.TransactionClient,
  reading: ActualReading,
) {
  const monthRange = getMaputoMonthRange(
    getCurrentMaputoMonth(reading.readingDate),
  );
  if (!monthRange) {
    throw new Error("Não foi possível determinar o mês da leitura.");
  }

  const [estimates, previousInvoice] = await Promise.all([
    transaction.invoice.findMany({
      where: {
        companyId: reading.companyId,
        meterId: reading.meterId,
        isEstimated: true,
        status: { not: "CANCELED" },
        previousReading: reading.previousReading,
        estimatedForPeriod: { lte: monthRange.start },
        reconciledBy: { is: null },
      },
      orderBy: [{ estimatedForPeriod: "asc" }, { issuanceDate: "asc" }],
      select: {
        id: true,
        invoiceNumber: true,
        estimatedForPeriod: true,
        billedConsumption: true,
      },
    }),
    transaction.invoice.findFirst({
      where: {
        companyId: reading.companyId,
        meterId: reading.meterId,
        isEstimated: false,
        status: { not: "CANCELED" },
        currentReading: reading.previousReading,
      },
      orderBy: [{ issuanceDate: "desc" }, { createdAt: "desc" }],
      select: { consumptionCreditRemaining: true },
    }),
  ]);

  const measuredConsumption = reading.reading.minus(reading.previousReading);
  if (measuredConsumption.lt(0)) {
    throw new Error("A leitura actual não pode ser inferior à leitura anterior.");
  }

  const zero = new Prisma.Decimal(0);
  const carriedCredit = previousInvoice?.consumptionCreditRemaining ?? zero;
  const estimatedTotal = estimates.reduce(
    (total, estimate) => total.plus(estimate.billedConsumption),
    zero,
  );
  const consumptionCreditApplied = carriedCredit.lt(measuredConsumption)
    ? carriedCredit
    : measuredConsumption;
  const remainingAfterCredit = measuredConsumption.minus(
    consumptionCreditApplied,
  );
  const estimatedConsumptionApplied = estimatedTotal.lt(remainingAfterCredit)
    ? estimatedTotal
    : remainingAfterCredit;
  const billedConsumption = remainingAfterCredit.minus(
    estimatedConsumptionApplied,
  );
  const consumptionCreditRemaining = carriedCredit
    .minus(consumptionCreditApplied)
    .plus(estimatedTotal.minus(estimatedConsumptionApplied));

  return {
    measuredConsumption,
    billedConsumption,
    estimatedConsumptionApplied,
    consumptionCreditApplied,
    consumptionCreditRemaining,
    estimates,
  };
}
