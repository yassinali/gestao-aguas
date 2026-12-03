import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { NextResponse } from "next/server"
import { Decimal } from "@prisma/client/runtime/library"
import { getRequestCompanyId, hasCompanyRoleAccess } from "@/lib/super-admin-company"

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

    const [company, invoices] = await Promise.all([
      prisma.company.findUnique({
        where: { id: companyId },
        select: {
          acceptCash: true,
          acceptCard: true,
          acceptBankTransfer: true,
          acceptEmola: true,
          acceptMpesa: true,
        },
      }),
      prisma.invoice.findMany({
        where: {
          companyId,
          status: { in: ["PENDING", "OVERDUE"] },
        },
        select: {
          id: true,
          invoiceNumber: true,
          totalAmount: true,
          lateFeeAmount: true,
          isEstimated: true,
          payments: { select: { amount: true } },
          contract: {
            include: {
              client: true,
            },
          },
        },
        orderBy: {
          dueDate: "asc",
        },
      }),
    ])
    if (!company) {
      return NextResponse.json({ error: "Empresa não encontrada." }, { status: 404 })
    }

    const paymentMethods = [
      company.acceptCash && "CASH",
      company.acceptCard && "CARD",
      company.acceptBankTransfer && "BANK_TRANSFER",
      company.acceptEmola && "EMOLA",
      company.acceptMpesa && "MPESA",
    ].filter((method): method is string => Boolean(method))

    const formattedInvoices = invoices.map(({ contract, payments, ...invoice }) => {
      const lateFeeAmount =
        payments.length > 0 ? new Decimal(0) : invoice.lateFeeAmount
      const amountPaid = payments.reduce(
        (total, payment) => total.plus(payment.amount),
        new Decimal(0),
      )
      const remainingAmount = Decimal.max(invoice.totalAmount.minus(amountPaid), 0)

      return {
        ...invoice,
        totalAmount: Number(invoice.totalAmount),
        lateFeeAmount: Number(lateFeeAmount),
        amountPaid: Number(amountPaid),
        remainingAmount: Number(remainingAmount),
        clientName: contract.client.name,
      }
    })

    return NextResponse.json({ invoices: formattedInvoices, paymentMethods })
  } catch (error) {
    console.error("[v0] Error fetching pending invoices:", error)
    return NextResponse.json({ error: "Failed to fetch pending invoices" }, { status: 500 })
  }
}
