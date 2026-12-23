import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getRequestCompanyId, hasCompanyRoleAccess } from "@/lib/super-admin-company";
import { NextResponse } from "next/server";

const DAY_IN_MS = 24 * 60 * 60 * 1000;

function parseDateRange(searchParams: URLSearchParams) {
  const fromValue = searchParams.get("from");
  const toValue = searchParams.get("to");
  if (
    !fromValue ||
    !toValue ||
    !/^\d{4}-\d{2}-\d{2}$/.test(fromValue) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(toValue)
  ) {
    return null;
  }

  const from = new Date(`${fromValue}T00:00:00.000Z`);
  const to = new Date(`${toValue}T00:00:00.000Z`);
  if (
    Number.isNaN(from.getTime()) ||
    Number.isNaN(to.getTime()) ||
    fromValue !== from.toISOString().slice(0, 10) ||
    toValue !== to.toISOString().slice(0, 10) ||
    from > to
  ) {
    return null;
  }

  to.setUTCDate(to.getUTCDate() + 1);
  return { from, to };
}

function roundMoney(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function getStatusCount(
  counts: { status: string; _count: { _all: number } }[],
  status: string,
) {
  return counts.find((item) => item.status === status)?._count._all ?? 0;
}

export async function GET(request: Request) {
  try {
    const session = await auth.api.getSession({ headers: request.headers });

    console.log("Session:", session);
    console.log("User role:", session?.user?.role);
    if (!session || !hasCompanyRoleAccess(session.user, ["ADMIN", "CASHIER"])) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const companyId = getRequestCompanyId(request, session.user);
    if (!companyId) {
      return NextResponse.json({ error: "Seleccione uma empresa." }, { status: 400 });
    }

    const dateRange = parseDateRange(new URL(request.url).searchParams);
    if (!dateRange) {
      return NextResponse.json(
        { error: "Indique um intervalo de datas válido." },
        { status: 400 },
      );
    }

    const periodFilter = { gte: dateRange.from, lt: dateRange.to };
    const now = new Date();
    const [
      company,
      totalClients,
      activeMeters,
      outstandingInvoices,
      paymentsInPeriod,
      invoicesInPeriod,
      noticeStatuses,
      orderStatuses,
      notices,
      orders,
    ] = await Promise.all([
      prisma.company.findUnique({
        where: { id: companyId },
        select: { name: true },
      }),
      prisma.client.count({ where: { companyId } }),
      prisma.meter.count({
        where: { companyId, status: "ACTIVE", isCurrentMeter: true },
      }),
      prisma.invoice.findMany({
        where: { companyId, status: { in: ["PENDING", "OVERDUE"] } },
        select: {
          totalAmount: true,
          lateFeeAmount: true,
          dueDate: true,
          payments: { select: { amount: true } },
        },
      }),
      prisma.payment.findMany({
        where: { companyId, paymentDate: periodFilter },
        select: { amount: true, paymentDate: true },
      }),
      prisma.invoice.findMany({
        where: { companyId, issuanceDate: periodFilter },
        select: {
          totalAmount: true,
          lateFeeAmount: true,
          status: true,
          dueDate: true,
          issuanceDate: true,
        },
      }),
      prisma.cutNotice.groupBy({
        by: ["status"],
        where: { companyId },
        _count: { _all: true },
      }),
      prisma.cutOrder.groupBy({
        by: ["status"],
        where: { companyId },
        _count: { _all: true },
      }),
      prisma.cutNotice.findMany({
        where: { companyId, createdAt: periodFilter },
        orderBy: { createdAt: "desc" },
        take: 10,
        select: {
          id: true,
          source: true,
          status: true,
          message: true,
          debtAmount: true,
          createdAt: true,
          cancellationNote: true,
          canceledAt: true,
          client: { select: { id: true, name: true } },
        },
      }),
      prisma.cutOrder.findMany({
        where: { companyId, createdAt: periodFilter },
        orderBy: { createdAt: "desc" },
        take: 10,
        select: {
          id: true,
          cycleKey: true,
          message: true,
          status: true,
          createdAt: true,
          cancellationNote: true,
          canceledAt: true,
          client: { select: { id: true, name: true } },
          meter: { select: { meterNumber: true } },
        },
      }),
    ]);

    if (!company) {
      return NextResponse.json({ error: "Empresa não encontrada." }, { status: 404 });
    }

    const openInvoiceTotals = outstandingInvoices.reduce(
      (totals, invoice) => {
        const total =
          Number(invoice.totalAmount) + Number(invoice.lateFeeAmount);
        const paid = invoice.payments.reduce(
          (sum, payment) => sum + Number(payment.amount),
          0,
        );
        const remaining = Math.max(0, total - paid);
        if (remaining > 0) {
          totals.count += 1;
          totals.amount += remaining;
          if (invoice.dueDate < now) totals.overdueCount += 1;
        }
        return totals;
      },
      { count: 0, amount: 0, overdueCount: 0 },
    );

    const grouping =
      dateRange.to.getTime() - dateRange.from.getTime() <= 45 * DAY_IN_MS
        ? "day"
        : "month";
    const bucketKey = (date: Date) =>
      grouping === "day"
        ? date.toISOString().slice(0, 10)
        : date.toISOString().slice(0, 7);
    const chartBuckets = new Map<
      string,
      { label: string; invoiced: number; received: number }
    >();
    const cursor = new Date(dateRange.from);
    if (grouping === "month") cursor.setUTCDate(1);
    while (cursor < dateRange.to) {
      const key = bucketKey(cursor);
      chartBuckets.set(key, {
        label:
          grouping === "day"
            ? cursor.toLocaleDateString("pt-MZ", {
                day: "2-digit",
                month: "short",
                timeZone: "UTC",
              })
            : cursor.toLocaleDateString("pt-MZ", {
                month: "short",
                year: "numeric",
                timeZone: "UTC",
              }),
        invoiced: 0,
        received: 0,
      });
      if (grouping === "day") cursor.setUTCDate(cursor.getUTCDate() + 1);
      else cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    }

    for (const invoice of invoicesInPeriod) {
      if (invoice.status === "CANCELED") continue;
      const bucket = chartBuckets.get(bucketKey(invoice.issuanceDate));
      if (bucket) {
        bucket.invoiced +=
          Number(invoice.totalAmount) + Number(invoice.lateFeeAmount);
      }
    }
    for (const payment of paymentsInPeriod) {
      const bucket = chartBuckets.get(bucketKey(payment.paymentDate));
      if (bucket) bucket.received += Number(payment.amount);
    }

    const invoiceStatusCounts = new Map<string, number>();
    for (const invoice of invoicesInPeriod) {
      const status =
        invoice.status === "PENDING" && invoice.dueDate < now
          ? "OVERDUE"
          : invoice.status;
      invoiceStatusCounts.set(status, (invoiceStatusCounts.get(status) ?? 0) + 1);
    }

    const activeNotices =
      getStatusCount(noticeStatuses, "PENDING") +
      getStatusCount(noticeStatuses, "DELIVERED");
    const cutOrders = orders.map(({ cycleKey, ...order }) => ({
      ...order,
      source: cycleKey.startsWith("AUTOMATIC:")
        ? "AUTOMATIC"
        : cycleKey.startsWith("MANUAL:")
          ? "MANUAL"
          : "EXCEL_IMPORT",
    }));

    return NextResponse.json({
      companyName: company.name,
      period: {
        from: dateRange.from.toISOString().slice(0, 10),
        to: new Date(dateRange.to.getTime() - DAY_IN_MS)
          .toISOString()
          .slice(0, 10),
        grouping,
      },
      kpis: {
        totalClients,
        activeMeters,
        outstandingInvoiceCount: openInvoiceTotals.count,
        outstandingAmount: roundMoney(openInvoiceTotals.amount),
        overdueInvoiceCount: openInvoiceTotals.overdueCount,
        revenueInPeriod: roundMoney(
          paymentsInPeriod.reduce(
            (sum, payment) => sum + Number(payment.amount),
            0,
          ),
        ),
        activeNotices,
        pendingOrders: getStatusCount(orderStatuses, "PENDING"),
        completedOrders: getStatusCount(orderStatuses, "COMPLETED"),
        canceledOrders: getStatusCount(orderStatuses, "CANCELED"),
      },
      trend: Array.from(chartBuckets.values()).map((bucket) => ({
        ...bucket,
        invoiced: roundMoney(bucket.invoiced),
        received: roundMoney(bucket.received),
      })),
      invoiceStatuses: ["PAID", "PENDING", "OVERDUE", "CANCELED"].map(
        (status) => ({
          status:
            status === "PAID"
              ? "Pagas"
              : status === "PENDING"
                ? "Pendentes"
                : status === "OVERDUE"
                  ? "Em atraso"
                  : "Canceladas",
          count: invoiceStatusCounts.get(status) ?? 0,
        }),
      ),
      notices: notices.map((notice) => ({
        ...notice,
        debtAmount: Number(notice.debtAmount),
      })),
      cutOrders,
    });
  } catch (error) {
    console.error("Erro ao carregar dashboard:", error);
    return NextResponse.json(
      { error: "Não foi possível carregar os dados do dashboard." },
      { status: 500 },
    );
  }
}
