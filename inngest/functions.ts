import { cron } from "inngest";
import { GET as runBillingRoute } from "@/app/api/cron/billing/route";
import { GET as runCutNoticesRoute } from "@/app/api/cron/cut-notices/route";
import { GET as runPlanPricingRoute } from "@/app/api/cron/plan-pricing/route";
import { GET as runTicketImageCleanupRoute } from "@/app/api/cron/ticket-image-cleanup/route";
import { runCompanyContactExpiration } from "@/lib/company-contact-expiration";
import { sendCutNotificationEmailDigests } from "@/lib/cut-notification-email-digest";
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

const MAX_WINDOW_MINUTES = 100; // 22:00 até 23:40

function randomDelayMinutes(maxMinutes: number) {
  return Math.floor(Math.random() * (maxMinutes + 1)); // 0..100
}

export const runBilling = inngest.createFunction(
  {
    id: "billing",
    triggers: [cron("TZ=Africa/Maputo 0 22 * * *")],
  },
  async ({ step }) => {
    const delay = randomDelayMinutes(MAX_WINDOW_MINUTES);
    if (delay > 0) {
      await step.sleep("delay-billing-window", `${delay}m`);
    }

    return step.run("run-billing", () =>
      runCronRoute("billing", runBillingRoute),
    );
  },
);

export const runCutNotices = inngest.createFunction(
  {
    id: "cut-notices",
    triggers: [cron("TZ=Africa/Maputo 0 22 * * *")],
  },
  async ({ step }) => {
    const delay = randomDelayMinutes(MAX_WINDOW_MINUTES);
    if (delay > 0) {
      await step.sleep("delay-cut-notices-window", `${delay}m`);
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
