import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { getRequestCompanyId, hasCompanyRoleAccess } from "@/lib/super-admin-company";
import { prisma } from "@/lib/prisma";

const PAGE_SIZE = 100;
const MAPUTO_OFFSET_HOURS = 2;

function getMaputoDayStart(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const calendarDate = new Date(Date.UTC(year, month - 1, day));
  if (
    calendarDate.getUTCFullYear() !== year ||
    calendarDate.getUTCMonth() !== month - 1 ||
    calendarDate.getUTCDate() !== day
  ) {
    return null;
  }

  return new Date(
    Date.UTC(year, month - 1, day, -MAPUTO_OFFSET_HOURS),
  );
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

    const { searchParams } = new URL(request.url);
    const fromParam = searchParams.get("from") ?? "";
    const toParam = searchParams.get("to") ?? "";
    const search = (searchParams.get("search") ?? "").trim();
    const pageParam = Number(searchParams.get("page") ?? "1");

    if (
      !Number.isInteger(pageParam) ||
      pageParam < 1 ||
      search.length > 100
    ) {
      return NextResponse.json(
        { error: "Os filtros da pesquisa são inválidos." },
        { status: 400 },
      );
    }

    const from = fromParam ? getMaputoDayStart(fromParam) : null;
    const toStart = toParam ? getMaputoDayStart(toParam) : null;
    if (
      (fromParam && !from) ||
      (toParam && !toStart) ||
      (from && toStart && from > toStart)
    ) {
      return NextResponse.json(
        { error: "Indique um intervalo de datas válido." },
        { status: 400 },
      );
    }

    const where: Prisma.MeterReadingWhereInput = {
      companyId,
      ...(from || toStart
        ? {
            readingDate: {
              ...(from && { gte: from }),
              ...(toStart && {
                lt: new Date(toStart.getTime() + 24 * 60 * 60 * 1000),
              }),
            },
          }
        : {}),
      ...(search
        ? {
            OR: [
              {
                meter: {
                  is: {
                    meterNumber: { contains: search, mode: "insensitive" },
                  },
                },
              },
              ...(Number.isInteger(Number(search))
                ? [
                    {
                      contract: {
                        is: { contractNumber: Number(search) },
                      },
                    },
                  ]
                : []),
              {
                contract: {
                  is: {
                    client: {
                      is: {
                        OR: [
                          { name: { contains: search, mode: "insensitive" } },
                          { email: { contains: search, mode: "insensitive" } },
                          { phone: { contains: search, mode: "insensitive" } },
                        ],
                      },
                    },
                  },
                },
              },
            ],
          }
        : {}),
    };

    const [readings, total] = await Promise.all([
      prisma.meterReading.findMany({
        where,
        orderBy: [
          { readingDate: "desc" },
          { createdAt: "desc" },
          { id: "desc" },
        ],
        skip: (pageParam - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        include: {
          meter: { select: { id: true, meterNumber: true } },
          contract: {
            select: {
              contractNumber: true,
              client: {
                select: { id: true, name: true, email: true, phone: true },
              },
            },
          },
          recordedBy: { select: { name: true } },
        },
      }),
      prisma.meterReading.count({ where }),
    ]);

    const meterIds = [...new Set(readings.map((reading) => reading.meterId))];
    const invoices = meterIds.length
      ? await prisma.invoice.findMany({
          where: {
            companyId,
            meterId: { in: meterIds },
            isEstimated: false,
            status: { not: "CANCELED" },
          },
          orderBy: { issuanceDate: "asc" },
          select: {
            id: true,
            meterId: true,
            invoiceNumber: true,
            previousReading: true,
            currentReading: true,
            consumption: true,
            billedConsumption: true,
            estimatedConsumptionApplied: true,
            consumptionCreditApplied: true,
            consumptionCreditRemaining: true,
            status: true,
            isEstimated: true,
            dueDate: true,
            issuanceDate: true,
            totalAmount: true,
            lateFeeAmount: true,
            reconciledEstimates: {
              select: {
                estimatedConsumption: true,
                estimatedInvoice: {
                  select: {
                    invoiceNumber: true,
                    estimatedForPeriod: true,
                  },
                },
              },
            },
            payments: { select: { amount: true } },
          },
        })
      : [];

    const readingsWithInvoices = readings.map((reading) => ({
      ...reading,
      lockedByInvoice:
        invoices.some(
          (invoice) =>
            invoice.meterId === reading.meterId &&
            invoice.issuanceDate >= reading.readingDate &&
            (invoice.previousReading.equals(reading.previousReading) &&
              invoice.currentReading.equals(reading.reading) &&
              invoice.consumption.equals(reading.consumption) ||
              invoice.currentReading.equals(reading.reading)),
        ),
      invoices: invoices
        .filter(
          (invoice) =>
            invoice.meterId === reading.meterId &&
            invoice.issuanceDate >= reading.readingDate &&
            invoice.previousReading.equals(reading.previousReading) &&
            invoice.currentReading.equals(reading.reading) &&
            invoice.consumption.equals(reading.consumption),
        )
        .map((invoice) => ({
          id: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
          status: invoice.status,
          isEstimated: invoice.isEstimated,
          dueDate: invoice.dueDate,
          consumption: invoice.consumption.toString(),
          billedConsumption: invoice.billedConsumption.toString(),
          estimatedConsumptionApplied:
            invoice.estimatedConsumptionApplied.toString(),
          consumptionCreditApplied:
            invoice.consumptionCreditApplied.toString(),
          consumptionCreditRemaining:
            invoice.consumptionCreditRemaining.toString(),
          reconciledEstimates: invoice.reconciledEstimates.map(
            (reconciliation) => ({
              estimatedConsumption:
                reconciliation.estimatedConsumption.toString(),
              estimatedInvoice: reconciliation.estimatedInvoice,
            }),
          ),
          totalAmount: invoice.totalAmount.toString(),
          lateFeeAmount: invoice.lateFeeAmount.toString(),
          paidAmount: invoice.payments
            .reduce(
              (sum, payment) => sum.plus(payment.amount),
              new Prisma.Decimal(0),
            )
            .toString(),
        })),
    }));

    return NextResponse.json({
      readings: readingsWithInvoices,
      pagination: {
        page: pageParam,
        pageSize: PAGE_SIZE,
        total,
        totalPages: Math.ceil(total / PAGE_SIZE),
      },
    });
  } catch (error) {
    console.error("Error fetching meter reading history:", error);
    return NextResponse.json(
      { error: "Não foi possível carregar o histórico de leituras." },
      { status: 500 },
    );
  }
}
