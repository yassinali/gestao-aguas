import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSubscriptionExpiry } from "@/lib/subscription";

const MAPUTO_UTC_OFFSET_HOURS = 2;
const DAY_IN_MILLISECONDS = 86_400_000;

function getMaputoDateParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Africa/Maputo",
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(date);

  return {
    year: Number(parts.find((part) => part.type === "year")?.value),
    month: Number(parts.find((part) => part.type === "month")?.value),
    day: Number(parts.find((part) => part.type === "day")?.value),
  };
}

function getNextBillingDateAfter(dueDate: Date, billingDay: number) {
  const localDate = getMaputoDateParts(dueDate);
  const monthOffset = billingDay > localDate.day ? 0 : 1;
  return new Date(
    Date.UTC(
      localDate.year,
      localDate.month - 1 + monthOffset,
      billingDay,
      -MAPUTO_UTC_OFFSET_HOURS,
    ),
  );
}

function isAuthorized(request: Request, secret: string) {
  const authorization = request.headers.get("authorization");
  const token = authorization?.replace(/^Bearer\s+/i, "");
  if (!token) return false;

  const expected = Buffer.from(secret);
  const received = Buffer.from(token);
  return received.length === expected.length && timingSafeEqual(received, expected);
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.error("CRON_SECRET is not configured");
    return NextResponse.json({ error: "Cut notice job is not configured." }, { status: 503 });
  }
  if (!isAuthorized(request, secret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const now = new Date();
  const companies = await prisma.company.findMany({
    where: { cutNoticeSettingsCompletedAt: { not: null } },
    select: {
      id: true,
      cutNoticeMinOverdueDays: true,
      cutNoticeMinimumDebt: true,
      cutOrderDelayDays: true,
      billingDay: true,
      trialEndsAt: true,
      paidUntil: true,
    },
  });
  const activeCompanies = companies.filter((company) => {
    const expiresAt = getSubscriptionExpiry(company.trialEndsAt, company.paidUntil);
    return !expiresAt || expiresAt.getTime() > now.getTime();
  });

  const results = {
    noticesCreated: 0,
    noticesResolved: 0,
    cutOrdersCreated: 0,
    failures: 0,
  };
  const activeStatuses = ["PENDING", "DELIVERED"] as const;

  for (const company of activeCompanies) {
    try {
      const clients = await prisma.client.findMany({
        where: {
          companyId: company.id,
          invoices: {
            some: {
              status: { in: ["PENDING", "OVERDUE"] },
              dueDate: { lt: now },
            },
          },
        },
        select: {
          id: true,
          invoices: {
            where: {
              status: { in: ["PENDING", "OVERDUE"] },
              dueDate: { lt: now },
            },
            select: {
              id: true,
              dueDate: true,
              contractId: true,
              meterId: true,
              totalAmount: true,
              lateFeeAmount: true,
              payments: { select: { amount: true } },
            },
          },
        },
      });

      const processedClientIds = new Set<string>();
      const minimumDays = company.cutNoticeMinOverdueDays;
      const minimumDebt = company.cutNoticeMinimumDebt !== null
        ? Number(company.cutNoticeMinimumDebt)
        : null;

      for (const client of clients) {
        processedClientIds.add(client.id);
        const unpaidInvoices = client.invoices
          .map((invoice) => {
            const paid = invoice.payments.reduce(
              (sum, payment) => sum + Number(payment.amount),
              0
            );
            return {
              invoice,
              debt: Math.max(
                0,
                Number(invoice.totalAmount) + Number(invoice.lateFeeAmount) - paid
              ),
            };
          })
          .filter(({ debt }) => debt > 0);

        const outstandingDebt = unpaidInvoices.reduce(
          (sum, item) => sum + item.debt,
          0
        );
        const existingNotice = await prisma.cutNotice.findFirst({
          where: {
            companyId: company.id,
            clientId: client.id,
            status: { in: [...activeStatuses] },
          },
          select: { id: true },
        });

        if (unpaidInvoices.length === 0 || outstandingDebt <= 0) {
          if (existingNotice) {
            const resolved = await prisma.cutNotice.updateMany({
              where: {
                companyId: company.id,
                clientId: client.id,
                status: { in: [...activeStatuses] },
              },
              data: { status: "RESOLVED", resolvedAt: now },
            });
            results.noticesResolved += resolved.count;
          }
          continue;
        }

        const oldestInvoice = unpaidInvoices.reduce((oldest, item) =>
          item.invoice.dueDate < oldest.invoice.dueDate ? item : oldest
        ).invoice;
        const overdueDays = Math.max(
          0,
          Math.floor((now.getTime() - oldestInvoice.dueDate.getTime()) / DAY_IN_MILLISECONDS)
        );
        const noticeEligibleInvoice = unpaidInvoices
          .map(({ invoice }) => ({
            invoice,
            noticeStartDate: getNextBillingDateAfter(
              invoice.dueDate,
              company.billingDay,
            ),
          }))
          .filter(
            ({ noticeStartDate }) =>
              Math.floor(
                (now.getTime() - noticeStartDate.getTime()) /
                  DAY_IN_MILLISECONDS,
              ) >= minimumDays,
          )
          .sort(
            (left, right) =>
              left.noticeStartDate.getTime() - right.noticeStartDate.getTime(),
          )[0];
        if (
          !noticeEligibleInvoice ||
          (minimumDebt !== null && outstandingDebt < minimumDebt)
        ) {
          if (existingNotice) {
            const resolved = await prisma.cutNotice.updateMany({
              where: {
                companyId: company.id,
                clientId: client.id,
                status: { in: [...activeStatuses] },
              },
              data: { status: "RESOLVED", resolvedAt: now },
            });
            results.noticesResolved += resolved.count;
          }
          continue;
        }

        if (existingNotice) continue;

        try {
          await prisma.cutNotice.create({
            data: {
              companyId: company.id,
              clientId: client.id,
              contractId: noticeEligibleInvoice.invoice.contractId,
              meterId: noticeEligibleInvoice.invoice.meterId,
              cycleKey: noticeEligibleInvoice.invoice.id,
              debtAmount: new Prisma.Decimal(outstandingDebt).toDecimalPlaces(2),
              overdueInvoiceCount: unpaidInvoices.length,
              overdueDays,
            },
          });
          results.noticesCreated += 1;
        } catch (error) {
          if (
            error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === "P2002"
          ) {
            continue;
          }
          throw error;
        }
      }

      const activeNotices = await prisma.cutNotice.findMany({
        where: {
          companyId: company.id,
          status: { in: [...activeStatuses] },
        },
        select: { id: true, clientId: true },
      });
      const orphanedNotices = activeNotices.filter(
        (notice) => !processedClientIds.has(notice.clientId)
      );
      if (orphanedNotices.length > 0) {
        const resolved = await prisma.cutNotice.updateMany({
          where: { id: { in: orphanedNotices.map((notice) => notice.id) } },
          data: { status: "RESOLVED", resolvedAt: now },
        });
        results.noticesResolved += resolved.count;
      }

      const orderEligibleAt = new Date(
        now.getTime() - company.cutOrderDelayDays * DAY_IN_MILLISECONDS,
      );
      const deliveredNotices = await prisma.cutNotice.findMany({
        where: {
          companyId: company.id,
          source: "AUTOMATIC",
          status: "DELIVERED",
          deliveredAt: { lte: orderEligibleAt },
        },
        select: { id: true, clientId: true },
      });

      for (const notice of deliveredNotices) {
        const unpaidInvoices = await prisma.invoice.findMany({
          where: {
            companyId: company.id,
            contract: { is: { clientId: notice.clientId } },
            status: { in: ["PENDING", "OVERDUE"] },
            dueDate: { lt: now },
          },
          select: {
            meterId: true,
            totalAmount: true,
            lateFeeAmount: true,
            payments: { select: { amount: true } },
          },
        });
        const meterIds = [
          ...new Set(
            unpaidInvoices
              .filter((invoice) => {
                const paid = invoice.payments.reduce(
                  (sum, payment) => sum + Number(payment.amount),
                  0,
                );
                return (
                  Number(invoice.totalAmount) +
                    Number(invoice.lateFeeAmount) -
                    paid >
                  0
                );
              })
              .map((invoice) => invoice.meterId),
          ),
        ];
        if (meterIds.length === 0) continue;

        const activeMeters = await prisma.meter.findMany({
          where: {
            id: { in: meterIds },
            companyId: company.id,
            status: "ACTIVE",
            isCurrentMeter: true,
          },
          select: { id: true, contractId: true },
        });

        for (const meter of activeMeters) {
          try {
            const created = await prisma.$transaction(async (transaction) => {
              const existingOrder = await transaction.cutOrder.findFirst({
                where: {
                  companyId: company.id,
                  meterId: meter.id,
                  OR: [
                    { cycleKey: `AUTOMATIC:${notice.id}:${meter.id}` },
                    { status: "PENDING" },
                  ],
                },
                select: { id: true },
              });
              if (existingOrder) return false;

              await transaction.cutOrder.create({
                data: {
                  companyId: company.id,
                  clientId: notice.clientId,
                  contractId: meter.contractId,
                  meterId: meter.id,
                  cycleKey: `AUTOMATIC:${notice.id}:${meter.id}`,
                  message:
                    "Ordem de corte automática: a dívida continua por pagar após o prazo do aviso.",
                },
              });
              return true;
            });
            if (created) results.cutOrdersCreated += 1;
          } catch (error) {
            if (
              error instanceof Prisma.PrismaClientKnownRequestError &&
              error.code === "P2002"
            ) {
              continue;
            }
            throw error;
          }
        }
      }
    } catch (error) {
      console.error(`Failed to generate cut notices for company ${company.id}:`, error);
      results.failures += 1;
    }
  }

  return NextResponse.json(results, { status: results.failures > 0 ? 500 : 200 });
}
