import { Prisma } from "@prisma/client"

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
