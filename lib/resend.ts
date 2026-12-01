import { Resend } from "resend";

const resendApiKey = process.env.RESEND_API_KEY;

if (!resendApiKey) {
  throw new Error("A variável de ambiente RESEND_API_KEY não está definida.");
}

export const resend = new Resend(resendApiKey);