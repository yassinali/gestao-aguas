import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { NextResponse } from "next/server"
import { getRequestCompanyId, hasCompanyRoleAccess } from "@/lib/super-admin-company"
import { isSuperAdminEmail } from "@/lib/super-admin"

export async function GET(request: Request) {
  try {
    const session = await auth.api.getSession({
      headers: request.headers,
    })

    if (!session || !hasCompanyRoleAccess(session.user, ["ADMIN"]))  {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const companyId = getRequestCompanyId(request, session.user)
    if (!companyId) return NextResponse.json({ error: "Seleccione uma empresa." }, { status: 400 })
    const isSuperAdmin = isSuperAdminEmail(session.user.email)

    const invoices = await prisma.invoice.findMany({
      where: {
        status: { not: "CANCELED" },
        contract:{
           client: {
           ...(isSuperAdmin ? { companyId } : { createdById: session.user.id }),
        },
        },       
      },
      select: {
        id: true,
        invoiceNumber: true,
        currentReading: true,
        consumption: true,
        billedConsumption: true,
        estimatedConsumptionApplied: true,
        consumptionCreditApplied: true,
        consumptionCreditRemaining: true,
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
        baseCharge: true,
        totalAmount: true,
        lateFeeAmount: true,
        isEstimated: true,
        status: true,
        issuanceDate: true,
        dueDate: true,
        payments: {
          select: { amount: true },
        },
      },
      orderBy: {
        issuanceDate: "desc",
      },
    })

    return NextResponse.json({
      invoices: invoices.map(({ payments, ...invoice }) => {
        const totalAmount = invoice.totalAmount.plus(invoice.lateFeeAmount)
        const totalPaid = payments.reduce((sum, payment) => sum + Number(payment.amount), 0)
        return {
          ...invoice,
          totalAmount,
          remainingAmount: Math.max(0, Number(totalAmount) - totalPaid),
        }
      }),
    })
  } catch (error) {
    console.error("Error fetching invoices:", error)
    return NextResponse.json({ error: "Failed to fetch invoices" }, { status: 500 })
  }
}
