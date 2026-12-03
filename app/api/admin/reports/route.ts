import { Prisma } from "@prisma/client";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getRequestCompanyId, hasCompanyRoleAccess } from "@/lib/super-admin-company";
import { NextResponse } from "next/server";

const REPORT_TYPES = [
  "debtors",
  "payments",
  "invoices",
  "consumption",
  "clients",
] as const;

type ReportType = (typeof REPORT_TYPES)[number];

function parseDateRange(searchParams: URLSearchParams) {
  const fromValue = searchParams.get("from");
  const toValue = searchParams.get("to");
  const from = fromValue ? new Date(`${fromValue}T00:00:00.000Z`) : null;
  const to = toValue ? new Date(`${toValue}T00:00:00.000Z`) : null;

  if (
    (fromValue && (!from || Number.isNaN(from.getTime()))) ||
    (toValue && (!to || Number.isNaN(to.getTime()))) ||
    (from && to && from > to)
  ) {
    return null;
  }

  if (to) to.setUTCDate(to.getUTCDate() + 1);
  return {
    ...(from && { gte: from }),
    ...(to && { lt: to }),
  };
}

function roundMoney(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export async function GET(request: Request) {
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session || !hasCompanyRoleAccess(session.user, ["ADMIN", "CASHIER"])) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const companyId = getRequestCompanyId(request, session.user);
    if (!companyId) {
      return NextResponse.json({ error: "Seleccione uma empresa." }, { status: 400 });
    }

    const searchParams = new URL(request.url).searchParams;
    const type = searchParams.get("type");
    if (!REPORT_TYPES.includes(type as ReportType)) {
      return NextResponse.json({ error: "Tipo de relatório inválido." }, { status: 400 });
    }

    const dateRange = parseDateRange(searchParams);
    if (!dateRange) {
      return NextResponse.json({ error: "Intervalo de datas inválido." }, { status: 400 });
    }

    const now = new Date();
    const company = await prisma.company.findUnique({
      where: { id: companyId },
      select: { name: true },
    });
    if (!company) return NextResponse.json({ error: "Empresa não encontrada." }, { status: 404 });

    let rows: Record<string, string | number | boolean | string[] | null>[] = [];

    if (type === "debtors") {
      const overdueWhere: Prisma.InvoiceWhereInput = {
        status: { in: ["PENDING", "OVERDUE"] },
        dueDate: { lt: now },
      };
      const clients = await prisma.client.findMany({
        where: {
          companyId,
          invoices: { some: overdueWhere },
        },
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          address: true,
          contracts: {
            select: {
              meters: { select: { meterNumber: true } },
            },
          },
          invoices: {
            where: overdueWhere,
            select: {
              id: true,
              invoiceNumber: true,
              dueDate: true,
              totalAmount: true,
              lateFeeAmount: true,
              payments: { select: { amount: true } },
            },
          },
        },
      });

      rows = clients.flatMap((client) => {
        const unpaidInvoices = client.invoices
          .map((invoice) => {
            const paid = invoice.payments.reduce(
              (sum, payment) => sum + Number(payment.amount),
              0
            );
            const debt = Math.max(
              0,
              Number(invoice.totalAmount) +
                Number(invoice.lateFeeAmount) -
                paid
            );
            return { invoice, debt };
          })
          .filter(({ debt }) => debt > 0);

        if (unpaidInvoices.length === 0) return [];
        const oldestDueDate = unpaidInvoices.reduce(
          (oldest, item) =>
            item.invoice.dueDate < oldest ? item.invoice.dueDate : oldest,
          unpaidInvoices[0].invoice.dueDate
        );
        const overdueDays = Math.max(
          0,
          Math.floor((now.getTime() - oldestDueDate.getTime()) / 86_400_000)
        );

        return [{
          id: client.id,
          name: client.name,
          email: client.email,
          phone: client.phone,
          address: client.address,
          meterNumbers: client.contracts.flatMap((contract) =>
            contract.meters.map((meter) => meter.meterNumber)
          ),
          overdueInvoices: unpaidInvoices.length,
          oldestDueDate: oldestDueDate.toISOString(),
          overdueDays,
          debtAmount: roundMoney(
            unpaidInvoices.reduce((sum, item) => sum + item.debt, 0)
          ),
        }];
      });
    } else if (type === "payments") {
      const payments = await prisma.payment.findMany({
        where: { companyId, ...(dateRange && { paymentDate: dateRange }) },
        select: {
          id: true,
          receiptNumber: true,
          amount: true,
          paymentMethod: true,
          paymentDate: true,
          client: { select: { name: true } },
          invoice: {
            select: {
              invoiceNumber: true,
              meter: { select: { meterNumber: true } },
            },
          },
        },
        orderBy: { paymentDate: "desc" },
      });
      rows = payments.map((payment) => ({
        id: payment.id,
        receiptNumber: payment.receiptNumber,
        date: payment.paymentDate.toISOString(),
        client: payment.client.name,
        invoiceNumber: payment.invoice.invoiceNumber,
        meterNumber: payment.invoice.meter?.meterNumber ?? "",
        paymentMethod: payment.paymentMethod,
        amount: Number(payment.amount),
      }));
    } else if (type === "invoices") {
      const invoices = await prisma.invoice.findMany({
        where: { companyId, ...(dateRange && { issuanceDate: dateRange }) },
        select: {
          id: true,
          invoiceNumber: true,
          issuanceDate: true,
          dueDate: true,
          status: true,
          isEstimated: true,
          consumption: true,
          totalAmount: true,
          lateFeeAmount: true,
          contract: { select: { client: { select: { name: true } } } },
          meter: { select: { meterNumber: true } },
          payments: { select: { amount: true } },
        },
        orderBy: { issuanceDate: "desc" },
      });
      rows = invoices.map((invoice) => {
        const paid = invoice.payments.reduce(
          (sum, payment) => sum + Number(payment.amount),
          0
        );
        const total = Number(invoice.totalAmount) + Number(invoice.lateFeeAmount);
        return {
          id: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
          client: invoice.contract.client.name,
          meterNumber: invoice.meter?.meterNumber ?? "",
          issuedAt: invoice.issuanceDate.toISOString(),
          dueDate: invoice.dueDate.toISOString(),
          status:
            invoice.status === "PENDING" && invoice.dueDate < now
              ? "OVERDUE"
              : invoice.status,
          estimated: invoice.isEstimated,
          consumption: Number(invoice.consumption),
          totalAmount: roundMoney(total),
          paidAmount: roundMoney(paid),
          remainingAmount: roundMoney(Math.max(0, total - paid)),
        };
      });
    } else if (type === "consumption") {
      const readings = await prisma.meterReading.findMany({
        where: { companyId, ...(dateRange && { readingDate: dateRange }) },
        select: {
          id: true,
          readingDate: true,
          previousReading: true,
          reading: true,
          consumption: true,
          isInitialReading: true,
          meter: { select: { meterNumber: true } },
          contract: {
            select: {
              contractNumber: true,
              client: { select: { name: true } },
            },
          },
        },
        orderBy: { readingDate: "desc" },
      });
      rows = readings.map((reading) => ({
        id: reading.id,
        date: reading.readingDate.toISOString(),
        client: reading.contract.client.name,
        contractNumber: reading.contract.contractNumber,
        meterNumber: reading.meter.meterNumber,
        previousReading: Number(reading.previousReading),
        currentReading: Number(reading.reading),
        consumption: Number(reading.consumption),
      }));
    } else {
      const clients = await prisma.client.findMany({
        where: { companyId, ...(dateRange && { createdAt: dateRange }) },
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          address: true,
          isActive: true,
          createdAt: true,
          contracts: {
            select: {
              isActive: true,
              meters: {
                select: {
                  status: true,
                  isCurrentMeter: true,
                  meterNumber: true,
                },
              },
            },
          },
        },
        orderBy: { name: "asc" },
      });
      rows = clients.map((client) => ({
        id: client.id,
        name: client.name,
        email: client.email,
        phone: client.phone,
        address: client.address,
        status: client.isActive ? "Activo" : "Inactivo",
        registeredAt: client.createdAt.toISOString(),
        contracts: client.contracts.length,
        activeContracts: client.contracts.filter((contract) => contract.isActive).length,
        meterNumbers: client.contracts.flatMap((contract) =>
          contract.meters.map((meter) => meter.meterNumber)
        ),
        activeMeters: client.contracts.reduce(
          (count, contract) =>
            count +
            contract.meters.filter(
              (meter) => meter.isCurrentMeter && meter.status === "ACTIVE"
            ).length,
          0
        ),
      }));
    }

    const total = roundMoney(
      rows.reduce(
        (sum, row) =>
          sum +
          Number(
            row.debtAmount ??
              row.amount ??
              row.remainingAmount ??
              row.consumption ??
              0
          ),
        0
      )
    );

    return NextResponse.json({
      type,
      companyName: company.name,
      rows,
      summary: { count: rows.length, total },
    });
  } catch (error) {
    console.error("Erro ao gerar relatório:", error);
    return NextResponse.json({ error: "Não foi possível gerar o relatório." }, { status: 500 });
  }
}
