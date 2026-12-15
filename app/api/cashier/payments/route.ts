import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { NextResponse } from "next/server"
import { Decimal } from "@prisma/client/runtime/library"
import { applyLateFeeIfDue } from "@/lib/billing"
import { subscriptionWriteGuard } from "@/lib/subscription"
import { getRequestCompanyId, hasCompanyRoleAccess } from "@/lib/super-admin-company"
import { isSuperAdminEmail } from "@/lib/super-admin"

const VALID_PAYMENT_METHODS = ["CASH", "CARD", "BANK_TRANSFER", "EMOLA", "MPESA"]
const PAYMENT_METHOD_SETTINGS = {
  CASH: "acceptCash",
  CARD: "acceptCard",
  BANK_TRANSFER: "acceptBankTransfer",
  EMOLA: "acceptEmola",
  MPESA: "acceptMpesa",
} as const

function isValidPaymentMethod(value: unknown): value is keyof typeof PAYMENT_METHOD_SETTINGS {
  return (
    typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(PAYMENT_METHOD_SETTINGS, value)
  )
}

function generateReceiptNumber(): string {
  const date = new Date()
  const timestamp = date.getTime().toString().substring(4)
  const random = Math.random().toString(36).substring(2, 7).toUpperCase()
  return `RCP-${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}-${random}${timestamp}`
}

export async function GET(request: Request) {
  try {
    const session = await auth.api.getSession({
      headers: request.headers,
    })

    if (!session || !hasCompanyRoleAccess(session.user, ["CASHIER", "ADMIN"])) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }
    const companyId = getRequestCompanyId(request, session.user)
    if (!companyId) return NextResponse.json({ error: "Seleccione uma empresa." }, { status: 400 })

    const { searchParams } = new URL(request.url)
    const invoiceId = searchParams.get("invoiceId")
    const paymentId = searchParams.get("paymentId")

    const where = {
      companyId,
      ...(invoiceId && { invoiceId }),
      ...(paymentId && { id: paymentId }),
    }

    const payments = await prisma.payment.findMany({
      where,
      select: {
        id: true,
        receiptNumber: true,
        amount: true,
        paymentMethod: true,
        paymentReference: true,
        paymentDate: true,
        invoice: {
          select: {
            id: true,
            invoiceNumber: true,
            issuanceDate: true,
            estimatedForPeriod: true,
            lateFeeAmount: true,
            contract: {
              select: {
                contractNumber: true,
              },
            },
            meter: {
              select: {
                zone: true,
                meterNumber: true,
              },
            },
          },
        },
        client: {
          select: {
            name: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    })

    return NextResponse.json({
      payments,
      printedBy: session.user.name || session.user.email,
    })
  } catch (error) {
    console.error("Error fetching payments:", error)
    return NextResponse.json({ error: "Failed to fetch payments" }, { status: 500 })
  }
}

export async function POST(request: Request) {
  try {
    const session = await auth.api.getSession({
      headers: request.headers,
    })

    if (!session || !hasCompanyRoleAccess(session.user, ["CASHIER", "ADMIN"])) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const companyId = getRequestCompanyId(request, session.user)
    if (!companyId) return NextResponse.json({ error: "Seleccione uma empresa." }, { status: 400 })
    const isSuperAdmin = isSuperAdminEmail(session.user.email)
    const subscriptionError = await subscriptionWriteGuard(companyId, isSuperAdmin)
    if (subscriptionError) return subscriptionError

    const body = await request.json()
    const paymentMethod = body.paymentMethod

    // Validation
    if (!body.invoiceId || !body.amount || !paymentMethod) {
      return NextResponse.json({ error: "invoiceId, amount, and paymentMethod are required" }, { status: 400 })
    }

    if (!isValidPaymentMethod(paymentMethod)) {
      return NextResponse.json(
        { error: `Invalid paymentMethod. Valid methods: ${VALID_PAYMENT_METHODS.join(", ")}` },
        { status: 400 },
      )
    }

    const amount = new Decimal(body.amount)
    if (amount.lte(0)) {
      return NextResponse.json({ error: "Amount must be greater than 0" }, { status: 400 })
    }

    const outcome = await prisma.$transaction(async (transaction) => {
      const company = await transaction.company.findUnique({
        where: { id: companyId },
        select: {
          acceptCash: true,
          acceptCard: true,
          acceptBankTransfer: true,
          acceptEmola: true,
          acceptMpesa: true,
        },
      })
      if (!company) {
        return { error: "Empresa não encontrada.", status: 404 as const }
      }
      if (!company[PAYMENT_METHOD_SETTINGS[paymentMethod]]) {
        return {
          error: "Este método de pagamento não está activo nas configurações da empresa.",
          status: 400 as const,
        }
      }

      const invoiceAccess = await transaction.invoice.findUnique({
        where: { id: body.invoiceId },
        select: { companyId: true },
      })

      if (!invoiceAccess) {
        return { error: "Invoice not found", status: 404 as const }
      }

      if (invoiceAccess.companyId !== companyId) {
        return {
          error: "Unauthorized - invoice not in your company",
          status: 403 as const,
        }
      }

      const invoice = await transaction.invoice.findUnique({
        where: { id: body.invoiceId },
        include: { contract: { include: { client: { select: { name: true } } } } },
      })

      if (!invoice) {
        return { error: "Invoice not found", status: 404 as const }
      }

      if (invoice.companyId !== companyId) {
        return {
          error: "Unauthorized - invoice not in your company",
          status: 403 as const,
        }
      }

      if (invoice.status === "PAID") {
        return { error: "Invoice is already paid", status: 400 as const }
      }
      if (invoice.status === "CANCELED") {
        return { error: "Não é possível registar pagamentos numa factura cancelada.", status: 400 as const }
      }

      const totalPaid = await transaction.payment.aggregate({
        where: { invoiceId: body.invoiceId },
        _sum: { amount: true },
      })
      const alreadyPaid = totalPaid._sum.amount || new Decimal(0)
      const totalDue = invoice.totalAmount
      const remainingAmount = totalDue.minus(alreadyPaid)

      if (amount.gt(remainingAmount)) {
        return {
          error: `Payment exceeds remaining amount. Remaining: ${remainingAmount}MT, attempted: ${amount}MT`,
          status: 400 as const,
        }
      }

      if (
        (invoice.lateFeeAmount.gt(0) || invoice.lateFeeAppliedAt)
      ) {
        await transaction.invoice.update({
          where: { id: invoice.id },
          data: {
            lateFeeAmount: new Decimal(0),
            lateFeeAppliedAt: null,
          },
        })
      }

      const payment = await transaction.payment.create({
        data: {
          companyId,
          invoiceId: body.invoiceId,
          clientId: invoice.contract.clientId,
          amount,
          paymentMethod,
          paymentReference: body.paymentReference || null,
          receiptNumber: generateReceiptNumber(),
          recordedById: session.user.id,
          notes: body.notes || null,
        },
      })

      if (alreadyPaid.plus(amount).gte(totalDue)) {
        await transaction.invoice.update({
          where: { id: body.invoiceId },
          data: { status: "PAID" },
        })
      } else {
        await applyLateFeeIfDue(transaction, body.invoiceId, new Date())
      }

      await transaction.log.create({
        data: {
          companyId,
          userId: session.user.id,
          action: "CREATE_PAYMENT",
          entity: "Client",
          entityId: invoice.contract.clientId,
          description: `Cliente "${invoice.contract.client.name}" Pagamento efectuado com sucesso para factura ${body.invoiceNumber}.`,
          ipAddress: request.headers.get("x-forwarded-for") || "unknown",
          userAgent: request.headers.get("user-agent") || "unknown",
        },
      })

      return { payment }
    })

    if ("error" in outcome) {
      return NextResponse.json(
        { error: outcome.error },
        { status: outcome.status },
      )
    }

    return NextResponse.json({ payment: outcome.payment }, { status: 201 })
  } catch (error) {
    console.error("Error creating payment:", error)
    return NextResponse.json({ error: "Failed to create payment" }, { status: 500 })
  }
}
