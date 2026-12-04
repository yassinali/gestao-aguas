import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getRequestCompanyId, hasCompanyRoleAccess } from "@/lib/super-admin-company"

export async function GET(request: Request) {
  try {
    const session = await auth.api.getSession({ headers: request.headers });

    if (!session || !hasCompanyRoleAccess(session.user, ["CASHIER", "ADMIN"])) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const companyId = getRequestCompanyId(request, session.user)
    if (!companyId) return NextResponse.json({ error: "Seleccione uma empresa." }, { status: 400 })

    const { searchParams } = new URL(request.url);
    const loadAll = searchParams.get("all") === "true";
    const statusParam = searchParams.get("status");
    const pageParam = searchParams.get("page");
    const page = pageParam ? Number.parseInt(pageParam, 10) : 1;
    const limit = 10;
    const skip = (page - 1) * limit;

    const whereClause: Prisma.InvoiceWhereInput = {
      companyId,
    };
    switch (statusParam) {
      case null:
      case "ALL":
        break;
      case "UNPAID":
        whereClause.status = { in: ["PENDING", "OVERDUE"] };
        break;
      case "PENDING":
      case "PAID":
      case "OVERDUE":
      case "CANCELED":
        whereClause.status = statusParam;
        break;
      default:
        return NextResponse.json({ error: "Estado de factura inválido." }, { status: 400 });
    }

    const now = new Date();
    const [invoices, totalCount, totalInvoices, pendingCount, paidCount, overdueCount] = await Promise.all([
      prisma.invoice.findMany({
        where: whereClause,
        include: {
          contract: {
            select: {
              client: {
                select: {
                  id: true,
                  name: true,
                  email: true,
                },
              },
            },
          },
          meter: true,
          issuedBy: { select: { name: true } },
          payments: { select: { amount: true } },
          reconciledEstimates: {
            include: {
              estimatedInvoice: {
                select: {
                  invoiceNumber: true,
                  estimatedForPeriod: true,
                },
              },
            },
          },
        },
        orderBy: { issuanceDate: "desc" },
        ...(!loadAll && { skip, take: limit }),
      }),
      prisma.invoice.count({
        where: whereClause,
      }),
      prisma.invoice.count({ where: { companyId } }),
      prisma.invoice.count({
        where: { companyId, status: "PENDING", dueDate: { gte: now } },
      }),
      prisma.invoice.count({ where: { companyId, status: "PAID" } }),
      prisma.invoice.count({
        where: {
          companyId,
          OR: [
            { status: "OVERDUE" },
            { status: "PENDING", dueDate: { lt: now } },
          ],
        },
      }),
    ]);

    const invoicesWithStatus = invoices.map((invoice) => {
      const totalPaid = invoice.payments.reduce(
        (sum, p) => sum + Number(p.amount),
        0
      );
      const totalAmount =
        Number(invoice.totalAmount) + Number(invoice.lateFeeAmount);
      const remainingAmount = totalAmount - totalPaid;
      const isOverdue =
        invoice.status === "OVERDUE" ||
        (invoice.status === "PENDING" && invoice.dueDate < now);

      return {
        ...invoice,
        totalAmount,
        remainingAmount,
        isOverdue,
        hasPayments: invoice.payments.length > 0,
      };
    });

    const totalPages = Math.ceil(totalCount / limit);
    return NextResponse.json({
      invoices: invoicesWithStatus,
      pagination: {
        currentPage: page,
        totalPages,
        totalCount,
        limit,
      },
      summary: {
        total: totalInvoices,
        pending: pendingCount,
        paid: paidCount,
        overdue: overdueCount,
      },
    });
  } catch (error) {
    console.error("Error fetching invoices:", error);
    return NextResponse.json(
      { error: "Failed to fetch invoices" },
      { status: 500 }
    );
  }
}
