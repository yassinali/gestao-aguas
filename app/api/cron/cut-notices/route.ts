import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSubscriptionExpiry } from "@/lib/subscription";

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
      trialEndsAt: true,
      paidUntil: true,
    },
  });
  const activeCompanies = companies.filter((company) => {
    const expiresAt = getSubscriptionExpiry(company.trialEndsAt, company.paidUntil);
    return !expiresAt || expiresAt.getTime() > now.getTime();
  });

  const results = { noticesCreated: 0, noticesResolved: 0, failures: 0 };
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
              totalAmount: true,
              lateFeeAmount: true,
              payments: { select: { amount: true } },
            },
          },
        },
      });

      const processedClientIds = new Set<string>();
      const minimumDays = company.cutNoticeMinOverdueDays ?? 1;
      const minimumDebt = company.cutNoticeMinimumDebt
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
          Math.floor((now.getTime() - oldestInvoice.dueDate.getTime()) / 86_400_000)
        );
        const qualifies =
          overdueDays >= minimumDays &&
          (minimumDebt === null || outstandingDebt >= minimumDebt);

        if (!qualifies) {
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
              cycleKey: oldestInvoice.id,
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
    } catch (error) {
      console.error(`Failed to generate cut notices for company ${company.id}:`, error);
      results.failures += 1;
    }
  }

  return NextResponse.json(results, { status: results.failures > 0 ? 500 : 200 });
}
