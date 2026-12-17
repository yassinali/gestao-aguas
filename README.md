This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Scheduled jobs

Scheduled work runs through Inngest; there are no Vercel Cron jobs. Sync the
deployed endpoint `https://<your-domain>/api/inngest` in Inngest and configure
`INNGEST_SIGNING_KEY` and `CRON_SECRET` in the deployment environment. The
daily billing, cut-notice, and plan-pricing jobs run at 22:00 UTC
(00:00 Africa/Maputo); ticket image cleanup runs at 23:00 UTC. Company contact
expiration runs hourly. Billing checks invoices after their configured due
date, applies the configured late-fee percentage once, and creates estimated
invoices on each company's configured billing day.
Subscription lifecycle notices run daily at 07:00 Africa/Maputo. They cover
25%, 10%, and 5% remaining in the 15-day trial or 30-day paid plan, the final
plan day, the day before deletion, and the final deletion day. The job checks
recent administrator/cashier access over the last three days to tailor the
feedback request. The 25% reminder links to a one-time public opinion form;
submissions are forwarded to `mozsoftware@gmail.com`. Expired company accounts
and their associated data are permanently deleted once 48 hours have passed
after expiry, after the final warning email succeeds. Deletion occurs on the
first 07:00 Africa/Maputo run after the full 48-hour grace period.

Apply the Prisma migration before deploying the new subscription lifecycle job.

For local development, configure `CRON_SECRET`, start the Inngest Dev Server with
`npx inngest-cli@latest dev` and run the app with `INNGEST_DEV=1`.

## Marketing email campaigns

Configure `OPENROUTER_API_KEY` in the deployment environment to generate
editable campaign drafts. `OPENROUTER_MODEL` is optional and defaults to
`openai/gpt-4o-mini`. Campaign delivery uses the existing `RESEND_API_KEY`;
`RESEND_MARKETING_FROM_EMAIL` can override the existing sender address.
Unsubscribe links use `MARKETING_UNSUBSCRIBE_SECRET` or `BETTER_AUTH_SECRET`,
which must be a stable random secret of at least 32 characters.

Apply the Prisma migration before deploying. Company administrators can opt in
or out under **Definições da Empresa**. Only verified administrators who have
actively opted in are eligible for campaigns; every campaign must be reviewed
and explicitly confirmed by the super administrator before sending.

## Google sign-in

Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in the application environment.
In Google Cloud Console, authorize the JavaScript origins
`https://aquaflowmz.space` and `https://gestao-aguas.vercel.app`, then add each
matching callback URL:

```text
https://aquaflowmz.space/api/auth/callback/google
https://gestao-aguas.vercel.app/api/auth/callback/google
```

The OAuth callback uses the same host where sign-in started, so the production
domain returns to itself and the Vercel domain returns to itself. If the `www`
production hostname is used, add its origin and callback URL as well.

Google sign-in links to an existing account only when Google returns the same
verified e-mail address. First-time Google registrations continue to the usual
onboarding flow, retaining any `ref` referral code; existing accounts return
to the dashboard without applying a referral again. A Google-linked user can
add a password from the profile after confirming an e-mail OTP. Once a password
exists, changing it requires the OTP, current password, and new password.
Passwords must be 8–128 characters and include uppercase and lowercase letters
and a number.
# aguas
# gestao-aguas
# gestao-aguas
