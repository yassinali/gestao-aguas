import { cron } from "inngest";
import { GET as runBillingRoute } from "@/app/api/cron/billing/route";
import { GET as runCutNoticesRoute } from "@/app/api/cron/cut-notices/route";
import { GET as runPlanPricingRoute } from "@/app/api/cron/plan-pricing/route";
import { GET as runTicketImageCleanupRoute } from "@/app/api/cron/ticket-image-cleanup/route";
import { runCompanyContactExpiration } from "@/lib/company-contact-expiration";
import { sendCutNotificationEmailDigests } from "@/lib/cut-notification-email-digest";
import { prisma } from "@/lib/prisma";
import {
  runSubscriptionLifecycle as processSubscriptionLifecycle,
} from "@/lib/subscription-lifecycle";
import { inngest } from "./client";

type CronRouteHandler = (request: Request) => Promise<Response>;

const MAPUTO_TIME_ZONE = "Africa/Maputo";
const MAPUTO_UTC_OFFSET = "+02:00";

type ScheduleEventData = {
  id?: string;
  source?: "admin" | "auto";
  startMinute?: number;
  endMinute?: number;
  delaySeconds?: number;
  timezone?: string;
};

async function runCronRoute(name: string, handler: CronRouteHandler) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    throw new Error(`CRON_SECRET is not configured for the ${name} job.`);
  }

  const response = await handler(
    new Request(`https://internal.invalid/api/cron/${name}`, {
      headers: { authorization: `Bearer ${secret}` },
    }),
  );
  const result: unknown = await response.json();

  if (!response.ok) {
    throw new Error(
      `${name} job failed with status ${response.status}: ${JSON.stringify(result)}`,
    );
  }

  if (
    typeof result === "object" &&
    result !== null &&
    "failures" in result &&
    typeof result.failures === "number" &&
    result.failures > 0
  ) {
    throw new Error(`${name} job reported ${result.failures} failure(s).`);
  }

  return result;
}

function getMaputoDateParts(now = new Date()) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: MAPUTO_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });

  const parts = Object.fromEntries(
    formatter
      .formatToParts(now)
      .filter((p) => p.type !== "literal")
      .map((p) => [p.type, p.value]),
  );

  const year = Number(parts.year);
  const month = Number(parts.month);
  const day = Number(parts.day);
  const nowSeconds =
    Number(parts.hour) * 3600 + Number(parts.minute) * 60 + Number(parts.second);

  return { year, month, day, nowSeconds };
}

function addDaysToYmd(year: number, month: number, day: number, daysToAdd: number) {
  const utcDate = new Date(Date.UTC(year, month - 1, day + daysToAdd));
  return {
    year: utcDate.getUTCFullYear(),
    month: String(utcDate.getUTCMonth() + 1).padStart(2, "0"),
    day: String(utcDate.getUTCDate()).padStart(2, "0"),
  };
}

async function calculateNextRunTimestamp(payload?: ScheduleEventData): Promise<string> {
  const dbSettings = await prisma.platformPlanSettings.findUnique({
    where: { id: "global" },
    select: {
      cutEmailStartMinute: true,
      cutEmailEndMinute: true,
      cutEmailDelaySeconds: true,
    },
  });

  const startMinute = payload?.startMinute ?? dbSettings?.cutEmailStartMinute;
  const endMinute = payload?.endMinute ?? dbSettings?.cutEmailEndMinute;
  const delaySeconds = payload?.delaySeconds ?? dbSettings?.cutEmailDelaySeconds ?? 2;

  if (
    typeof startMinute !== "number" ||
    typeof endMinute !== "number" ||
    startMinute < 0 ||
    endMinute > 23 * 60 + 59 ||
    startMinute >= endMinute
  ) {
    throw new Error("Janela de horário inválida para calculateNextRunTimestamp.");
  }

  const now = new Date();
  const { year, month, day, nowSeconds } = getMaputoDateParts(now);
  const startSec = startMinute * 60;
  const endSec = Math.max(startSec, endMinute * 60 - delaySeconds);

  let dayOffset = 0;
  let minSec = Math.max(startSec, nowSeconds);
  let maxSec = endSec;

  if (nowSeconds > endSec) {
    dayOffset = 1;
    minSec = startSec;
    maxSec = endSec;
  }

  const span = Math.max(0, maxSec - minSec);
  const chosenSec = minSec + (span === 0 ? 0 : Math.floor(Math.random() * (span + 1)));

  const hh = String(Math.floor(chosenSec / 3600)).padStart(2, "0");
  const mm = String(Math.floor((chosenSec % 3600) / 60)).padStart(2, "0");
  const ss = String(chosenSec % 60).padStart(2, "0");

  const targetDate = addDaysToYmd(year, month, day, dayOffset);
  return `${targetDate.year}-${targetDate.month}-${targetDate.day}T${hh}:${mm}:${ss}${MAPUTO_UTC_OFFSET}`;
}

export const runDailyJobs = inngest.createFunction(
  {
    id: "daily-billing-and-cuts",
    triggers: [{ event: "app/schedule.updated" }],
    cancelOn: [
      {
        event: "app/schedule.updated",
        if: "async.data.id == event.data.id",
      },
    ],
  },
  async ({ event, step }) => {
    const payload = (event.data ?? {}) as ScheduleEventData;
    const scheduleId = payload.id ?? "global";

    const runAt = await step.run("calc-next-run", () =>
      calculateNextRunTimestamp(payload),
    );

    await step.sleepUntil("wait-until-window", runAt);

    await step.run("run-billing", () =>
      runCronRoute("billing", runBillingRoute),
    );

    await step.run("run-cut-notices", () =>
      runCronRoute("cut-notices", runCutNoticesRoute),
    );

    await step.run("schedule-next-day", async () => {
      await inngest.send({
        name: "app/schedule.updated",
        data: {
          id: scheduleId,
          source: "auto",
          startMinute: payload.startMinute,
          endMinute: payload.endMinute,
          delaySeconds: payload.delaySeconds,
          timezone: MAPUTO_TIME_ZONE,
        },
      });
    });

    return { scheduledFor: runAt, status: "completed" };
  },
);

export const expireInvalidCompanyContacts = inngest.createFunction(
  {
    id: "company-contact-expiration",
    triggers: [cron("0 * * * *")],
  },
  async ({ step }) => {
    return step.run("expire-invalid-company-contacts", async () => {
      const result = await runCompanyContactExpiration();
      if (result.failures > 0) {
        throw new Error(
          `Contact expiration failed for ${result.failures} company(s).`,
        );
      }
      return result;
    });
  },
);

export const sendCutNotificationDigests = inngest.createFunction(
  {
    id: "cut-notification-email-digests",
    triggers: [cron("* * * * *")],
    concurrency: { limit: 1 },
  },
  async ({ step }) =>
    step.run("send-cut-notification-email-digests", async () => {
      const result = await sendCutNotificationEmailDigests();
      if (result.failures > 0) {
        throw new Error(
          `Cut notification email digest reported ${result.failures} failure(s).`,
        );
      }
      return result;
    }),
);

export const applyScheduledPlanPricing = inngest.createFunction(
  {
    id: "plan-pricing",
    triggers: [cron("0 22 * * *")],
  },
  async ({ step }) =>
    step.run(
      "apply-scheduled-plan-pricing",
      () => runCronRoute("plan-pricing", runPlanPricingRoute),
    ),
);

export const cleanUpTicketImages = inngest.createFunction(
  {
    id: "ticket-image-cleanup",
    triggers: [cron("0 23 * * *")],
  },
  async ({ step }) =>
    step.run(
      "clean-up-ticket-images",
      () => runCronRoute("ticket-image-cleanup", runTicketImageCleanupRoute),
    ),
);

export const runSubscriptionLifecycle = inngest.createFunction(
  {
    id: "subscription-lifecycle",
    triggers: [cron("0 5 * * *")],
  },
  async ({ step }) => {
    const result = await step.run(
      "send-plan-notices-and-delete-expired-companies",
      processSubscriptionLifecycle,
    );
    if (result.failures > 0) {
      throw new Error(
        `Subscription lifecycle job failed for ${result.failures} operation(s).`,
      );
    }
    return result;
  },
);
