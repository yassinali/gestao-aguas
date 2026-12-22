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

const MAPUTO_TIME_ZONE = "Africa/Maputo";
const MAPUTO_UTC_OFFSET_MS = 2 * 60 * 60 * 1000;

async function getConfiguredWindowWaitSeconds() {
  const settings = await prisma.platformPlanSettings.findUnique({
    where: { id: "global" },
    select: {
      cutEmailStartMinute: true,
      cutEmailEndMinute: true,
      cutEmailDelaySeconds: true,
    },
  });
  if (!settings) {
    throw new Error("As configurações globais do horário de envio não existem.");
  }
  if (
    settings.cutEmailStartMinute < 0 ||
    settings.cutEmailEndMinute > 23 * 60 + 59 ||
    settings.cutEmailStartMinute >= settings.cutEmailEndMinute ||
    settings.cutEmailDelaySeconds < 2 ||
    settings.cutEmailDelaySeconds > 30
  ) {
    throw new Error("As configurações do horário de envio são inválidas.");
  }

  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: MAPUTO_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const localDate = Object.fromEntries(
    parts.map(({ type, value }) => [type, value]),
  );
  const [year, month, day] = `${localDate.year}-${localDate.month}-${localDate.day}`
    .split("-")
    .map(Number);
  const maputoMidnight = Date.UTC(year, month - 1, day) - MAPUTO_UTC_OFFSET_MS;
  const windowStart =
    maputoMidnight + settings.cutEmailStartMinute * 60 * 1000;
  const windowEnd =
    maputoMidnight + settings.cutEmailEndMinute * 60 * 1000;
  const latestRunAt = windowEnd - settings.cutEmailDelaySeconds * 1000;
  const earliestRunAt = Math.max(now.getTime(), windowStart);

  if (earliestRunAt > latestRunAt) return null;

  const maxDelaySeconds = Math.floor((latestRunAt - earliestRunAt) / 1000);
  const randomOffsetSeconds = Math.floor(
    Math.random() * (maxDelaySeconds + 1),
  );
  const targetRunAt = earliestRunAt + randomOffsetSeconds * 1000;
  return Math.max(0, Math.ceil((targetRunAt - now.getTime()) / 1000));
}

async function isInsideConfiguredWindow() {
  const settings = await prisma.platformPlanSettings.findUnique({
    where: { id: "global" },
    select: {
      cutEmailStartMinute: true,
      cutEmailEndMinute: true,
    },
  });
  if (!settings) {
    throw new Error("As configurações globais do horário de envio não existem.");
  }

  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: MAPUTO_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const localTime = Object.fromEntries(
    parts.map(({ type, value }) => [type, value]),
  );
  const currentMinute =
    Number(localTime.hour) * 60 + Number(localTime.minute);
  return (
    currentMinute >= settings.cutEmailStartMinute &&
    currentMinute < settings.cutEmailEndMinute
  );
}

export const runBilling = inngest.createFunction(
  {
    id: "billing",
    triggers: [cron("TZ=Africa/Maputo 0 0 * * *")],
  },
  async ({ step }) => {
    const waitSeconds = await step.run(
      "calculate-billing-window",
      getConfiguredWindowWaitSeconds,
    );
    if (waitSeconds === null) {
      return { skipped: true, reason: "outside-configured-window" };
    }
    if (waitSeconds > 0) {
      await step.sleep("delay-billing-window", `${waitSeconds}s`);
    }
    const shouldRun = await step.run(
      "validate-billing-window",
      isInsideConfiguredWindow,
    );
    if (!shouldRun) return { skipped: true, reason: "outside-configured-window" };

    return step.run("run-billing", () =>
      runCronRoute("billing", runBillingRoute),
    );
  },
);

export const runCutNotices = inngest.createFunction(
  {
    id: "cut-notices",
    triggers: [cron("TZ=Africa/Maputo 0 0 * * *")],
  },
  async ({ step }) => {
    const waitSeconds = await step.run(
      "calculate-cut-notices-window",
      getConfiguredWindowWaitSeconds,
    );
    if (waitSeconds === null) {
      return { skipped: true, reason: "outside-configured-window" };
    }
    if (waitSeconds > 0) {
      await step.sleep("delay-cut-notices-window", `${waitSeconds}s`);
    }
    const shouldRun = await step.run(
      "validate-cut-notices-window",
      isInsideConfiguredWindow,
    );
    if (!shouldRun) {
      return { skipped: true, reason: "outside-configured-window" };
    }

    return step.run(
      "run-cut-notices",
      () => runCronRoute("cut-notices", runCutNoticesRoute),
    );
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
