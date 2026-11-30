import { serve } from "inngest/next";
import { expireInvalidCompanyContacts } from "@/inngest/functions";
import { inngest } from "@/inngest/client";

export const maxDuration = 60;

export const { GET, POST, PUT } = serve({
  client: inngest,
  functions: [expireInvalidCompanyContacts],
});
