import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";

const SETTINGS_ID = "global";

function isAuthorized(request: Request, secret: string) {
  const authorization = request.headers.get("authorization");
  const token = authorization?.replace(/^Bearer\s+/i, "");
  if (!token) return false;

  const expected = Buffer.from(secret);
  const received = Buffer.from(token);
  return (
    received.length === expected.length &&
    timingSafeEqual(received, expected)
  );
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.error("CRON_SECRET is not configured");
    return NextResponse.json(
      { error: "Plan pricing job is not configured." },
      { status: 503 },
    );
  }
  if (!isAuthorized(request, secret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const now = new Date();
  const changes = await prisma.scheduledPlanPriceChange.findMany({
    where: {
      notificationSentAt: { not: null },
      appliedAt: null,
      effectiveAt: { lte: now },
    },
    orderBy: [{ effectiveAt: "asc" }, { createdAt: "asc" }],
  });

  const results = { applied: 0, skipped: 0, failures: 0 };
  for (const change of changes) {
    try {
      const applied = await prisma.$transaction(async (transaction) => {
        const claimed = await transaction.scheduledPlanPriceChange.updateMany({
          where: { id: change.id, appliedAt: null },
          data: { appliedAt: now },
        });
        if (claimed.count !== 1) return false;

        if (change.targetMode === "ALL") {
          await transaction.company.updateMany({
            data: { planPriceMzn: change.newPriceMzn },
          });
          await transaction.platformPlanSettings.update({
            where: { id: SETTINGS_ID },
            data: { planPriceMzn: change.newPriceMzn },
          });
        } else {
          const companyIds = Array.isArray(change.targetCompanyIds)
            ? change.targetCompanyIds.filter(
                (id): id is string => typeof id === "string",
              )
            : [];
          if (companyIds.length === 0) {
            throw new Error(`Selected price change ${change.id} has no companies.`);
          }
          await transaction.company.updateMany({
            where: { id: { in: companyIds } },
            data: { planPriceMzn: change.newPriceMzn },
          });
        }
        return true;
      });

      if (applied) results.applied += 1;
      else results.skipped += 1;
    } catch (error) {
      console.error(`Failed to apply plan price change ${change.id}:`, error);
      results.failures += 1;
    }
  }

  return NextResponse.json(results, {
    status: results.failures > 0 ? 500 : 200,
  });
}
