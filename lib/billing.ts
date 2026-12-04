import { Prisma } from "@prisma/client"

const MAPUTO_TIME_ZONE = "Africa/Maputo"
const MAPUTO_UTC_OFFSET_HOURS = 2
const DAY_IN_MILLISECONDS = 24 * 60 * 60 * 1000

interface BillingDueSettings {
  billingDay: number
  billingDueDay: number | null
  billingDueNextMonth: boolean
}

function getMaputoDateParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: MAPUTO_TIME_ZONE,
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

export function getInvoiceDueDate(
  settings: BillingDueSettings,
  issuedAt: Date,
  fallbackDays: number,
) {
  if (settings.billingDueDay === null) {
    return new Date(issuedAt.getTime() + fallbackDays * DAY_IN_MILLISECONDS)
  }

  const localDate = getMaputoDateParts(issuedAt)
  const dueDay = settings.billingDueDay
  const dueIsNextMonth =
    dueDay < settings.billingDay ||
    (dueDay > settings.billingDay && settings.billingDueNextMonth)
  const dueMonthOffset = dueIsNextMonth
    ? dueDay < settings.billingDay
      ? Number(localDate.day > dueDay)
      : Number(localDate.day >= settings.billingDay)
    : Number(localDate.day > dueDay)
  const monthIndex =
    localDate.year * 12 +
    (localDate.month - 1) +
    dueMonthOffset
  const year = Math.floor(monthIndex / 12)
  const month = (monthIndex % 12) + 1
  const nextDayMidnight = new Date(
    Date.UTC(year, month - 1, dueDay + 1, -MAPUTO_UTC_OFFSET_HOURS),
  )

  return new Date(nextDayMidnight.getTime() - 1)
}

export function invoiceTotalWithLateFee(
  invoice: {
    totalAmount: Prisma.Decimal
    lateFeeAmount: Prisma.Decimal
  },
) {
  return invoice.totalAmount.plus(invoice.lateFeeAmount)
}

export async function applyLateFeeIfDue(
  transaction: Prisma.TransactionClient,
  invoiceId: string,
  now: Date,
) {
  const invoice = await transaction.invoice.findUnique({
    where: { id: invoiceId },
    include: {
      company: { select: { lateFeePercentage: true } },
      payments: { select: { amount: true } },
    },
  })

  if (!invoice || invoice.status === "PAID" || invoice.status === "CANCELED") {
    return invoice
  }

  const paidAmount = invoice.payments.reduce(
    (total, payment) => total.plus(payment.amount),
    new Prisma.Decimal(0),
  )
  if (paidAmount.gt(0)) {
    const data: Prisma.InvoiceUpdateInput = {}
    if (invoice.lateFeeAmount.gt(0) || invoice.lateFeeAppliedAt) {
      data.lateFeeAmount = new Prisma.Decimal(0)
      data.lateFeeAppliedAt = null
    }
    if (paidAmount.gte(invoice.totalAmount)) {
      data.status = "PAID"
    } else if (invoice.dueDate < now && invoice.status === "PENDING") {
      data.status = "OVERDUE"
    }
    if (Object.keys(data).length === 0) return invoice

    return transaction.invoice.update({
      where: { id: invoice.id },
      data,
    })
  }

  if (invoice.dueDate >= now) return invoice

  const remainingAmount = invoiceTotalWithLateFee(invoice).minus(paidAmount)

  if (remainingAmount.lte(0)) {
    return transaction.invoice.update({
      where: { id: invoice.id },
      data: { status: "PAID" },
    })
  }

  const shouldApplyFee =
    invoice.lateFeeAppliedAt === null &&
    invoice.company.lateFeePercentage.gt(0)
  const lateFeeAmount = shouldApplyFee
    ? remainingAmount
        .mul(invoice.company.lateFeePercentage)
        .div(100)
        .toDecimalPlaces(2)
    : invoice.lateFeeAmount

  if (invoice.status === "PENDING" || shouldApplyFee) {
    return transaction.invoice.update({
      where: { id: invoice.id },
      data: {
        status: "OVERDUE",
        ...(shouldApplyFee && {
          lateFeeAmount,
          lateFeeAppliedAt: now,
        }),
      },
    })
  }

  return invoice
}
