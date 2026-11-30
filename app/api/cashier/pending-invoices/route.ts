import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { NextResponse } from "next/server"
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

    const invoices = await prisma.invoice.findMany({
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
        contract:{
          include:{
            client:true,
          }
        }
      },
      orderBy: {
        dueDate: "asc",
      },
    })

    const formattedInvoices = invoices.map(({ contract, ...invoice }) => ({
      ...invoice,
      totalAmount: invoice.totalAmount.plus(invoice.lateFeeAmount),
      clientName: contract.client.name,
    }))

    return NextResponse.json({ invoices: formattedInvoices })
  } catch (error) {
    console.error("[v0] Error fetching pending invoices:", error)
    return NextResponse.json({ error: "Failed to fetch pending invoices" }, { status: 500 })
  }
}
