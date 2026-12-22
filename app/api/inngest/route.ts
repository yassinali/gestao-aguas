import { serve } from "inngest/next";
import { inngest } from "@/inngest/client";
import {
  applyScheduledPlanPricing,
  cleanUpTicketImages,
  expireInvalidCompanyContacts,
  runDailyJobs,
  runSubscriptionLifecycle,
  sendCutNotificationDigests,
} from "@/inngest/functions";

export const { GET, POST, PUT } = serve({
  client: inngest,
  functions: [
    runDailyJobs,
    expireInvalidCompanyContacts,
    sendCutNotificationDigests,
    applyScheduledPlanPricing,
    cleanUpTicketImages,
    runSubscriptionLifecycle,
  ],
});
