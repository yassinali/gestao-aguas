import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";
import { getRequestCompanyId, hasCompanyRoleAccess } from "@/lib/super-admin-company";

export async function GET(request: Request) {
  try {
    const session = await auth.api.getSession({
      headers: request.headers,
    });

    if (!session || !hasCompanyRoleAccess(session.user, ["ADMIN", "CASHIER"])) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const companyId = getRequestCompanyId(request, session.user);
    if (!companyId) return NextResponse.json({ error: "Seleccione uma empresa." }, { status: 400 });

    const invoices = await prisma.invoice.findMany({
      where: {
        companyId,
      },
      select: {
        id: true,
        invoiceNumber: true,
        consumption: true,
        billedConsumption: true,
        estimatedConsumptionApplied: true,
        consumptionCreditApplied: true,
        consumptionCreditRemaining: true,
        totalAmount: true,
        lateFeeAmount: true,
        isEstimated: true,
        status: true,
        issuanceDate: true,
        dueDate: true,
        clients: {
          select: {
            name: true,
          },
        },
      },
      orderBy: {
        issuanceDate: "desc",
      },
    });

    const formattedInvoices = invoices.map((i) => ({
      ...i,
      totalAmount: i.totalAmount.plus(i.lateFeeAmount),
      clientName: i.clients.length > 0 ? i.clients[0].name : null,
      clients: undefined,
    }));

    return NextResponse.json({ invoices: formattedInvoices });
  } catch (error) {
    console.error("Error fetching invoices:", error);
    return NextResponse.json(
      { error: "Failed to fetch invoices" },
      { status: 500 }
    );
  }
}
