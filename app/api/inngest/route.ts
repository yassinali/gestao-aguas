import { serve } from "inngest/next";
import {
  applyScheduledPlanPricing,
  cleanUpTicketImages,
  expireInvalidCompanyContacts,
  runBilling,
  runCutNotices,
  runSubscriptionLifecycle,
  sendCutNotificationDigests,
} from "@/inngest/functions";
import { inngest } from "@/inngest/client";

export const maxDuration = 60;

export const { GET, POST, PUT } = serve({
  client: inngest,
  functions: [
    expireInvalidCompanyContacts,
    runBilling,
    runCutNotices,
    sendCutNotificationDigests,
    applyScheduledPlanPricing,
    cleanUpTicketImages,
    runSubscriptionLifecycle,
  ],
});
