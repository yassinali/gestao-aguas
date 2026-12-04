import { NextResponse } from "next/server"
import { timingSafeEqual } from "node:crypto"
import { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { applyLateFeeIfDue, getInvoiceDueDate } from "@/lib/billing"
import { getSubscriptionExpiry } from "@/lib/subscription"
import { nextInvoiceNumber } from "@/lib/invoice-number"

const BILLING_TIME_ZONE = "Africa/Maputo"
const BILLING_TIME_ZONE_OFFSET_HOURS = 2

function getLocalDateParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: BILLING_TIME_ZONE,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(date)

  return {
    year: Number(parts.find((part) => part.type === "year")?.value),
    month: Number(parts.find((part) => part.type === "month")?.value),
    day: Number(parts.find((part) => part.type === "day")?.value),
  }
}

function maputoMidnight(year: number, month: number, day: number) {
  return new Date(
    Date.UTC(year, month - 1, day, -BILLING_TIME_ZONE_OFFSET_HOURS),
  )
}

function previousBillingPeriodStart(
  year: number,
  month: number,
  billingDay: number,
) {
  const previousMonth = new Date(Date.UTC(year, month - 2, 1))
  return maputoMidnight(
    previousMonth.getUTCFullYear(),
    previousMonth.getUTCMonth() + 1,
    billingDay,
  )
}

function isAuthorized(request: Request, secret: string) {
  const authorization = request.headers.get("authorization")
  const token = authorization?.replace(/^Bearer\s+/i, "")
  if (!token) return false

  const expected = Buffer.from(secret)
  const received = Buffer.from(token)
  return (
    received.length === expected.length &&
    timingSafeEqual(received, expected)
  )
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret) {
    console.error("CRON_SECRET is not configured")
    return NextResponse.json(
      { error: "Billing job is not configured" },
      { status: 503 },
    )
  }

  if (!isAuthorized(request, secret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const now = new Date()
  const localDate = getLocalDateParts(now)
  const allCompanies = await prisma.company.findMany({
    select: {
      id: true,
      billingDay: true,
      billingDueDay: true,
      billingDueNextMonth: true,
      enableEstimatedInvoices: true,
      estimatedInvoiceSampleSize: true,
      minimumCharge: true,
      minimumCubicMeters: true,
      pricePerCubicMeter: true,
      trialEndsAt: true,
      paidUntil: true,
    },
  })
  const companies = allCompanies.filter(({ trialEndsAt, paidUntil }) => {
    const expiresAt = getSubscriptionExpiry(trialEndsAt, paidUntil)
    return !expiresAt || expiresAt.getTime() > now.getTime()
  })

  const results = {
    estimatedInvoicesCreated: 0,
    estimatedInvoicesSkipped: 0,
    lateFeesApplied: 0,
    overdueInvoicesUpdated: 0,
    failures: 0,
  }

  if (companies.length > 0) {
    const overdueInvoices = await prisma.invoice.findMany({
      where: {
        companyId: { in: companies.map(({ id }) => id) },
        status: { in: ["PENDING", "OVERDUE"] },
        dueDate: { lt: now },
      },
      select: { id: true, status: true, lateFeeAppliedAt: true },
    })

    for (const invoice of overdueInvoices) {
      try {
        const updated = await prisma.$transaction((transaction) =>
          applyLateFeeIfDue(transaction, invoice.id, now),
        )
        if (updated?.lateFeeAppliedAt && !invoice.lateFeeAppliedAt) {
          results.lateFeesApplied += 1
        }
        if (invoice.status === "PENDING" && updated?.status === "OVERDUE") {
          results.overdueInvoicesUpdated += 1
        }
      } catch (error) {
        console.error(`Failed to process late fee for invoice ${invoice.id}:`, error)
        results.failures += 1
      }
    }
  }

  for (const company of companies) {
    if (
      !company.enableEstimatedInvoices ||
      company.billingDay !== localDate.day
    ) {
      continue
    }

    const periodEnd = maputoMidnight(
      localDate.year,
      localDate.month,
      company.billingDay + 1,
    )
    const periodStart = previousBillingPeriodStart(
      localDate.year,
      localDate.month,
      company.billingDay,
    )
    const issuer = await prisma.user.findFirst({
      where: { companyId: company.id, role: "ADMIN" },
      select: { id: true },
      orderBy: { createdAt: "asc" },
    })

    if (!issuer) {
      console.error(`No administrator found for company ${company.id}`)
      results.failures += 1
      continue
    }

    const meters = await prisma.meter.findMany({
      where: {
        companyId: company.id,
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
      },
    })

    for (const meter of meters) {
      try {
        const [periodReading, periodInvoice, existingEstimate] =
          await Promise.all([
            prisma.meterReading.findFirst({
              where: {
                meterId: meter.id,
                readingDate: { gte: periodStart, lt: periodEnd },
              },
              select: { id: true },
            }),
            prisma.invoice.findFirst({
              where: {
                companyId: company.id,
                meterId: meter.id,
                issuanceDate: { gte: periodStart, lt: periodEnd },
                status: { not: "CANCELED" },
              },
              select: { id: true },
            }),
            prisma.invoice.findFirst({
              where: {
                meterId: meter.id,
                estimatedForPeriod: periodStart,
              },
              select: { id: true },
            }),
          ])

        if (periodReading || periodInvoice || existingEstimate) {
          results.estimatedInvoicesSkipped += 1
          continue
        }

        const previousInvoices = await prisma.invoice.findMany({
          where: {
            companyId: company.id,
            contractId: meter.contractId,
            meterId: meter.id,
            isEstimated: false,
            status: { not: "CANCELED" },
            issuanceDate: { lt: periodStart },
          },
          orderBy: { issuanceDate: "desc" },
          take: company.estimatedInvoiceSampleSize,
          select: { totalAmount: true, billedConsumption: true },
        })

        const estimatedTotal = previousInvoices.length
          ? previousInvoices
              .reduce(
                (sum, invoice) => sum.plus(invoice.totalAmount),
                new Prisma.Decimal(0),
              )
              .div(previousInvoices.length)
              .toDecimalPlaces(2)
          : new Prisma.Decimal(company.minimumCharge)
        const estimatedConsumption = previousInvoices.length
          ? previousInvoices
              .reduce(
                (sum, invoice) => sum.plus(invoice.billedConsumption),
                new Prisma.Decimal(0),
              )
              .div(previousInvoices.length)
              .toDecimalPlaces(3)
          : new Prisma.Decimal(company.minimumCubicMeters)

        await prisma.$transaction(async (transaction) => {
          const invoiceNumber = await nextInvoiceNumber(transaction, company.id)
          await transaction.invoice.create({
            data: {
              companyId: company.id,
              contractId: meter.contractId,
              meterId: meter.id,
              invoiceNumber,
              previousReading: meter.lastReading,
              currentReading: meter.lastReading.plus(estimatedConsumption),
              consumption: estimatedConsumption,
              billedConsumption: estimatedConsumption,
              baseCharge: company.minimumCharge,
              unitPrice: company.pricePerCubicMeter,
              totalAmount: estimatedTotal,
              isEstimated: true,
              estimatedForPeriod: periodStart,
              notes: previousInvoices.length
                ? `Consumo estimado pela média das últimas ${previousInvoices.length} faturas com leitura.`
                : "Consumo estimado pelo encargo mínimo; não existe histórico de faturas com leitura.",
              dueDate: getInvoiceDueDate(company, now, 15),
              issuedById: issuer.id,
            },
          })
        })
        results.estimatedInvoicesCreated += 1
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2002"
        ) {
          results.estimatedInvoicesSkipped += 1
          continue
        }
        console.error(
          `Failed to generate estimated invoice for meter ${meter.id}:`,
          error,
        )
        results.failures += 1
      }
    }
  }

  return NextResponse.json(results, {
    status: results.failures > 0 ? 500 : 200,
  })
}
