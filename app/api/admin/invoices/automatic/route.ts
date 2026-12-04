import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { getRequestCompanyId, hasCompanyRoleAccess } from "@/lib/super-admin-company";
import { isSuperAdminEmail } from "@/lib/super-admin";
import { getCurrentMaputoMonth, getMaputoMonthRange } from "@/lib/maputo-month";
import { nextInvoiceNumber } from "@/lib/invoice-number";
import { reconcileInvoiceConsumption } from "@/lib/invoice-reconciliation";
import { prisma } from "@/lib/prisma";
import { getInvoiceDueDate } from "@/lib/billing";
import { subscriptionWriteGuard } from "@/lib/subscription";

export const runtime = "nodejs";

async function getMonthlyCandidates(companyId: string, month: string) {
  const range = getMaputoMonthRange(month);
  if (!range) return null;

  const [company, meters] = await Promise.all([
    prisma.company.findUnique({
      where: { id: companyId },
      select: {
        minimumCharge: true,
        minimumCubicMeters: true,
        pricePerCubicMeter: true,
        estimatedInvoiceSampleSize: true,
        billingDay: true,
        billingDueDay: true,
        billingDueNextMonth: true,
      },
    }),
    prisma.meter.findMany({
      where: {
        companyId,
        status: "ACTIVE",
        isCurrentMeter: true,
        contract: {
          is: {
            isActive: true,
            client: { is: { isActive: true } },
          },
        },
      },
      select: {
        id: true,
        contractId: true,
        lastReading: true,
        readings: {
          where: { readingDate: { gte: range.start, lt: range.end } },
          orderBy: { readingDate: "desc" },
          take: 1,
          select: {
            id: true,
            reading: true,
            previousReading: true,
            consumption: true,
            isInitialReading: true,
            readingDate: true,
          },
        },
      },
    }),
  ]);
  if (!company) return null;

  const meterIds = meters.map((meter) => meter.id);
  const [invoices, periodEstimates] = await Promise.all([
    prisma.invoice.findMany({
      where: {
        companyId,
        meterId: { in: meterIds },
        issuanceDate: { gte: range.start, lt: range.end },
        status: { not: "CANCELED" },
      },
      select: { meterId: true, isEstimated: true },
    }),
    prisma.invoice.findMany({
      where: {
        companyId,
        meterId: { in: meterIds },
        estimatedForPeriod: range.start,
      },
      select: { meterId: true },
    }),
  ]);
  const actualInvoicedMeterIds = new Set(
    invoices
      .filter(({ isEstimated }) => !isEstimated)
      .map(({ meterId }) => meterId),
  );
  const invoicedMeterIds = new Set([
    ...invoices.map(({ meterId }) => meterId),
    ...periodEstimates.map(({ meterId }) => meterId),
  ]);

  const readingsToInvoice = meters.filter(
    (meter) =>
      meter.readings.length > 0 &&
      !actualInvoicedMeterIds.has(meter.id),
  );
  const metersWithoutReadings = meters.filter(
    (meter) => meter.readings.length === 0 && !invoicedMeterIds.has(meter.id),
  );
  const initialReadingsAvailable = readingsToInvoice.filter(
    (meter) => meter.readings[0].isInitialReading,
  ).length;

  return {
    range,
    company,
    meters,
    readingsToInvoice,
    metersWithoutReadings,
    readingsAvailable: meters.filter(
      (meter) =>
        meter.readings.length > 0,
    ).length,
    initialReadingsSkipped: 0,
    initialReadingsAvailable,
    alreadyInvoiced:
      meters.length -
      readingsToInvoice.length -
      metersWithoutReadings.length,
  };
}

export async function GET(request: Request) {
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session || !hasCompanyRoleAccess(session.user, ["ADMIN", "CASHIER"])) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const companyId = getRequestCompanyId(request, session.user);
    if (!companyId) {
      return NextResponse.json(
        { error: "Seleccione uma empresa." },
        { status: 400 },
      );
    }

    const month = getCurrentMaputoMonth();
    const result = await getMonthlyCandidates(companyId, month);
    if (!result) {
      return NextResponse.json({ error: "Empresa não encontrada." }, { status: 404 });
    }

    return NextResponse.json({
      month,
      monthLabel: result.range.label,
      readingsAvailable: result.readingsAvailable,
      readingsToInvoice: result.readingsToInvoice.length,
      metersWithoutReadings: result.metersWithoutReadings.length,
      initialReadingsSkipped: result.initialReadingsSkipped,
      initialReadingsAvailable: result.initialReadingsAvailable,
      alreadyInvoiced: result.alreadyInvoiced,
    });
  } catch (error) {
    console.error("Error previewing automatic invoices:", error);
    return NextResponse.json(
      { error: "Não foi possível verificar as leituras do mês." },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session || !hasCompanyRoleAccess(session.user, ["ADMIN", "CASHIER"])) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const companyId = getRequestCompanyId(request, session.user);
    if (!companyId) {
      return NextResponse.json(
        { error: "Seleccione uma empresa." },
        { status: 400 },
      );
    }

    const subscriptionError = await subscriptionWriteGuard(
      companyId,
      isSuperAdminEmail(session.user.email),
    );
    if (subscriptionError) return subscriptionError;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "O pedido de facturação não contém dados válidos." },
        { status: 400 },
      );
    }
    if (
      typeof body !== "object" ||
      body === null ||
      !("includeWithoutReadings" in body) ||
      typeof body.includeWithoutReadings !== "boolean"
    ) {
      return NextResponse.json(
        { error: "Indique se deve incluir contadores sem leitura." },
        { status: 400 },
      );
    }

    const month = getCurrentMaputoMonth();
    const result = await getMonthlyCandidates(companyId, month);
    if (!result) {
      return NextResponse.json({ error: "Empresa não encontrada." }, { status: 404 });
    }

    const candidates = [
      ...result.readingsToInvoice.map((meter) => ({
        meter,
        reading: meter.readings[0],
      })),
      ...(body.includeWithoutReadings
        ? result.metersWithoutReadings.map((meter) => ({
            meter,
            reading: null,
          }))
        : []),
    ];

    let readingsInvoiced = 0;
    let estimatesCreated = 0;
    let skipped = 0;
    const now = new Date();
    const dueDate = getInvoiceDueDate(result.company, now, 15);
    await prisma.$transaction(
      async (transaction) => {
        for (const candidate of candidates) {
          const { meter, reading } = candidate;
          const [existingInvoice, existingEstimate, currentReading] =
            await Promise.all([
              transaction.invoice.findFirst({
                where: {
                  companyId,
                  meterId: meter.id,
                  issuanceDate: {
                    gte: result.range.start,
                    lt: result.range.end,
                  },
                  status: { not: "CANCELED" },
                  isEstimated: false,
                },
                select: { id: true },
              }),
              transaction.invoice.findFirst({
                where: {
                  companyId,
                  meterId: meter.id,
                  estimatedForPeriod: result.range.start,
                },
                select: { id: true },
              }),
              transaction.meterReading.findFirst({
                where: {
                  companyId,
                  meterId: meter.id,
                  readingDate: {
                    gte: result.range.start,
                    lt: result.range.end,
                  },
                },
                orderBy: { readingDate: "desc" },
                select: {
                  companyId: true,
                  meterId: true,
                  id: true,
                  reading: true,
                  previousReading: true,
                  consumption: true,
                  readingDate: true,
                },
              }),
            ]);

          if (existingInvoice || (!reading && existingEstimate)) {
            skipped += 1;
            continue;
          }

          if (
            reading &&
            (!currentReading || currentReading.id !== reading.id)
          ) {
            skipped += 1;
            continue;
          }
          if (!reading && currentReading) {
            skipped += 1;
            continue;
          }

          const baseCharge = result.company.minimumCharge;
          const unitPrice = result.company.pricePerCubicMeter;
          let previousReading = meter.lastReading;
          let currentReadingValue: Prisma.Decimal;
          let consumption: Prisma.Decimal;
          let billedConsumption: Prisma.Decimal;
          let totalAmount: Prisma.Decimal;
          let isEstimated = false;
          let estimatedForPeriod: Date | null = null;
          let notes: string;
          let reconciliation:
            | Awaited<ReturnType<typeof reconcileInvoiceConsumption>>
            | null = null;

          if (reading) {
            if (!currentReading) {
              skipped += 1;
              continue;
            }
            reconciliation = await reconcileInvoiceConsumption(
              transaction,
              currentReading,
            );
            previousReading = reading.previousReading;
            currentReadingValue = reading.reading;
            consumption = reconciliation.measuredConsumption;
            billedConsumption = reconciliation.billedConsumption;
            const minimumCubicMeters = new Prisma.Decimal(
              result.company.minimumCubicMeters,
            );
            totalAmount = billedConsumption.lte(minimumCubicMeters)
              ? baseCharge
              : baseCharge.plus(
                  billedConsumption.minus(minimumCubicMeters).mul(unitPrice),
                );
            notes = `Factura automática da leitura registada em ${month}.`;
            if (
              reconciliation.estimates.length > 0 ||
              reconciliation.consumptionCreditApplied.gt(0) ||
              reconciliation.consumptionCreditRemaining.gt(0)
            ) {
              notes += ` Acerto de estimativas: consumo medido ${consumption.toString()} m³; consumo facturado ${billedConsumption.toString()} m³.`;
            }
          } else {
            const previousInvoices = await transaction.invoice.findMany({
              where: {
                companyId,
                contractId: meter.contractId,
                meterId: meter.id,
                isEstimated: false,
                status: { not: "CANCELED" },
                issuanceDate: { lt: result.range.start },
              },
              orderBy: { issuanceDate: "desc" },
              take: result.company.estimatedInvoiceSampleSize,
              select: { totalAmount: true, billedConsumption: true },
            });

            totalAmount = previousInvoices.length
              ? previousInvoices
                  .reduce(
                    (sum, invoice) => sum.plus(invoice.totalAmount),
                    new Prisma.Decimal(0),
                  )
                  .div(previousInvoices.length)
                  .toDecimalPlaces(2)
              : new Prisma.Decimal(result.company.minimumCharge);
            consumption = previousInvoices.length
              ? previousInvoices
                  .reduce(
                    (sum, invoice) => sum.plus(invoice.billedConsumption),
                    new Prisma.Decimal(0),
                  )
                  .div(previousInvoices.length)
                  .toDecimalPlaces(3)
              : new Prisma.Decimal(result.company.minimumCubicMeters);
            currentReadingValue = previousReading.plus(consumption);
            billedConsumption = consumption;
            isEstimated = true;
            estimatedForPeriod = result.range.start;
            notes = previousInvoices.length
              ? `Consumo estimado pela média das últimas ${previousInvoices.length} facturas com leitura.`
              : "Consumo estimado pelo encargo mínimo; não existe histórico de facturas com leitura.";
          }

          const invoiceNumber = await nextInvoiceNumber(transaction, companyId);
          const invoice = await transaction.invoice.create({
            data: {
              companyId,
              contractId: meter.contractId,
              meterId: meter.id,
              invoiceNumber,
              previousReading,
              currentReading: currentReadingValue,
              consumption,
              billedConsumption,
              estimatedConsumptionApplied:
                reconciliation?.estimatedConsumptionApplied ?? new Prisma.Decimal(0),
              consumptionCreditApplied:
                reconciliation?.consumptionCreditApplied ?? new Prisma.Decimal(0),
              consumptionCreditRemaining:
                reconciliation?.consumptionCreditRemaining ?? new Prisma.Decimal(0),
              baseCharge,
              unitPrice,
              totalAmount,
              isEstimated,
              estimatedForPeriod,
              notes,
              dueDate,
              issuedById: session.user.id,
            },
          });
          if (reconciliation?.estimates.length) {
            await transaction.invoiceEstimateReconciliation.createMany({
              data: reconciliation.estimates.map((estimate) => ({
                actualInvoiceId: invoice.id,
                estimatedInvoiceId: estimate.id,
                estimatedConsumption: estimate.billedConsumption,
              })),
            });
          }

          if (isEstimated) estimatesCreated += 1;
          else readingsInvoiced += 1;
        }
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        maxWait: 10_000,
        timeout: 60_000,
      },
    );

    return NextResponse.json({
      month,
      readingsInvoiced,
      estimatesCreated,
      skipped,
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2034"
    ) {
      return NextResponse.json(
        { error: "A faturação entrou em conflito com outra operação. Actualize e tente novamente." },
        { status: 409 },
      );
    }
    console.error("Error creating automatic invoices:", error);
    return NextResponse.json(
      { error: "Não foi possível gerar as facturas automaticamente." },
      { status: 500 },
    );
  }
}
