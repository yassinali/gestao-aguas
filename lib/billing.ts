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

  if (
    !invoice ||
    invoice.dueDate >= now ||
    invoice.status === "PAID" ||
    invoice.status === "CANCELED"
  ) {
    return invoice
  }

  const paidAmount = invoice.payments.reduce(
    (total, payment) => total.plus(payment.amount),
    new Prisma.Decimal(0),
  )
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
