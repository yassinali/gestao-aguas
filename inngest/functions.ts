import { cron } from "inngest";
import { runCompanyContactExpiration } from "@/lib/company-contact-expiration";
import { inngest } from "./client";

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
