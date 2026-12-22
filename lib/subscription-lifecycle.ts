import { createHash, randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import {
  getSubscriptionPlanType,
  getSubscriptionExpiry,
  PLAN_DURATION_DAYS,
} from "@/lib/subscription";
import { getTrialDurationDays } from "@/lib/plan-pricing";
import { isValidEmail, normalizeEmail } from "@/lib/email";
import { sendSubscriptionNoticeEmail } from "@/lib/mail";
import { prisma } from "@/lib/prisma";
import {
  getDueSubscriptionNoticeStages,
  getSubscriptionDeletionScheduleAt,
  isSubscriptionEligibleForDeletion,
  type SubscriptionNoticeStage,
} from "@/lib/subscription-notice-schedule";

const DAY_IN_MILLISECONDS = 24 * 60 * 60 * 1000;
const RECENT_ACCESS_WINDOW_MILLISECONDS = 3 * DAY_IN_MILLISECONDS;

interface NoticeRecipient {
  userId: string | null;
  email: string;
  name: string;
  inactive: boolean;
}

function getNoticeRecipients(
  company: {
    name: string;
    email: string;
    users: Array<{
      id: string;
      name: string;
      email: string;
      sessions: Array<{ updatedAt: Date }>;
    }>;
  },
  now: Date,
): NoticeRecipient[] {
  const recentAccessCutoff = new Date(
    now.getTime() - RECENT_ACCESS_WINDOW_MILLISECONDS,
  );
  const recentAdminAccess = company.users.some(
    (user) => user.sessions[0]?.updatedAt >= recentAccessCutoff,
  );
  const recipients = new Map<string, NoticeRecipient>();
  const companyEmail = normalizeEmail(company.email);

  if (isValidEmail(companyEmail)) {
    const companyEmailUser = company.users.find(
      (user) => normalizeEmail(user.email) === companyEmail,
    );
    recipients.set(companyEmail, {
      userId: companyEmailUser?.id ?? null,
      email: companyEmail,
      name: company.name,
      inactive: !recentAdminAccess,
    });
  }

  for (const user of company.users) {
    const email = normalizeEmail(user.email);
    if (!isValidEmail(email)) continue;

    recipients.set(email, {
      userId: user.id,
      email,
      name: user.name || company.name,
      inactive: !user.sessions[0] ||
        user.sessions[0].updatedAt < recentAccessCutoff,
    });
  }

  return [...recipients.values()];
}

async function sendNoticeOnce({
  company,
  expiresAt,
  deletionAt,
  planType,
  stage,
  recipient,
}: {
  company: { id: string; name: string };
  expiresAt: Date;
  deletionAt: Date;
  planType: "trial" | "paid";
  stage: SubscriptionNoticeStage;
  recipient: NoticeRecipient;
}) {
  const notification = await prisma.companySubscriptionNotice.upsert({
    where: {
      companyId_expiresAt_stage_recipient: {
        companyId: company.id,
        expiresAt,
        stage,
        recipient: recipient.email,
      },
    },
    create: {
      companyId: company.id,
      expiresAt,
      stage,
      recipient: recipient.email,
    },
    update: {},
    select: { id: true, sentAt: true },
  });
  if (notification.sentAt) return false;

  const idempotencyKey = createHash("sha256")
    .update(
      `${company.id}:${expiresAt.toISOString()}:${stage}:${recipient.email}`,
    )
    .digest("hex");
  const feedbackRequest =
    stage === "REMAINING_25_PERCENT"
      ? await prisma.companySubscriptionFeedbackRequest.upsert({
          where: {
            companyId_planExpiresAt_recipientEmail: {
              companyId: company.id,
              planExpiresAt: expiresAt,
              recipientEmail: recipient.email,
            },
          },
          create: {
            companyId: company.id,
            companyName: company.name,
            recipientEmail: recipient.email,
            recipientName: recipient.name,
            planType: planType === "trial" ? "TRIAL" : "PAID",
            planExpiresAt: expiresAt,
            token: randomBytes(32).toString("hex"),
          },
          update: {
            companyName: company.name,
            recipientName: recipient.name,
            planType: planType === "trial" ? "TRIAL" : "PAID",
          },
          select: { token: true },
        })
      : null;

  await sendSubscriptionNoticeEmail({
    to: recipient.email,
    userId: recipient.userId ?? undefined,
    customerName: recipient.name,
    companyName: company.name,
    planType,
    stage,
    expiresAt,
    deletionAt,
    inactive: recipient.inactive,
    idempotencyKey,
    feedbackToken: feedbackRequest?.token,
  });

  await prisma.companySubscriptionNotice.update({
    where: { id: notification.id },
    data: { sentAt: new Date() },
  });
  return true;
}

async function deleteExpiredCompany(
  companyId: string,
  expectedExpiry: Date,
  now: Date,
) {
  if (!isSubscriptionEligibleForDeletion(expectedExpiry, now)) return false;

  return prisma.$transaction(
    async (transaction) => {
      const company = await transaction.company.findUnique({
        where: { id: companyId },
        select: { trialEndsAt: true, paidUntil: true },
      });
      if (!company) return false;

      const currentExpiry = getSubscriptionExpiry(
        company.trialEndsAt,
        company.paidUntil,
      );
      if (
        !currentExpiry ||
        currentExpiry.getTime() !== expectedExpiry.getTime() ||
        !isSubscriptionEligibleForDeletion(currentExpiry, now)
      ) {
        return false;
      }

      const users = await transaction.user.findMany({
        where: { companyId },
        select: { id: true },
      });
      const userIds = users.map(({ id }) => id);

      await transaction.log.deleteMany({ where: { companyId } });
      if (userIds.length > 0) {
        await transaction.log.deleteMany({
          where: { userId: { in: userIds } },
        });
      }

      await transaction.company.delete({ where: { id: companyId } });
      if (userIds.length > 0) {
        await transaction.user.deleteMany({ where: { id: { in: userIds } } });
      }

      return true;
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
}

export async function runSubscriptionLifecycle(now = new Date()) {
  const trialDurationDays = await getTrialDurationDays();
  const companies = await prisma.company.findMany({
    where: {
      OR: [{ trialEndsAt: { not: null } }, { paidUntil: { not: null } }],
    },
    select: {
      id: true,
      name: true,
      email: true,
      trialEndsAt: true,
      paidUntil: true,
      users: {
        where: { role: { in: ["ADMIN", "CASHIER"] }, isActive: true },
        select: {
          id: true,
          name: true,
          email: true,
          sessions: {
            orderBy: { updatedAt: "desc" },
            take: 1,
            select: { updatedAt: true },
          },
        },
      },
    },
  });

  const results = { notificationsSent: 0, companiesDeleted: 0, failures: 0 };

  for (const company of companies) {
    const expiresAt = getSubscriptionExpiry(
      company.trialEndsAt,
      company.paidUntil,
    );
    if (!expiresAt) continue;

    const isTrial =
      getSubscriptionPlanType(company.trialEndsAt, company.paidUntil) === "trial";
    const planType = isTrial ? "trial" : "paid";
    const durationDays = isTrial ? trialDurationDays : PLAN_DURATION_DAYS;
    const deletionAt = getSubscriptionDeletionScheduleAt(expiresAt);
    const stages = getDueSubscriptionNoticeStages(
      expiresAt,
      durationDays,
      now,
    );
    if (stages.length === 0) continue;

    const recipients = getNoticeRecipients(company, now);
    if (recipients.length === 0) {
      console.error(
        `No valid subscription notice recipient for company ${company.id}.`,
      );
      results.failures += 1;
      continue;
    }

    let finalDeletionNoticeSent = false;
    for (const stage of stages) {
      let stageSucceeded = true;
      for (const recipient of recipients) {
        try {
          if (
            await sendNoticeOnce({
              company,
              expiresAt,
              deletionAt,
              planType,
              stage,
              recipient,
            })
          ) {
            results.notificationsSent += 1;
          }
        } catch (error) {
          console.error(
            `Failed to send ${stage} subscription notice for company ${company.id}:`,
            error,
          );
          results.failures += 1;
          stageSucceeded = false;
        }
      }

      if (stage === "FINAL_DELETION_DAY") {
        finalDeletionNoticeSent = stageSucceeded;
      }
    }

    if (finalDeletionNoticeSent) {
      try {
        if (await deleteExpiredCompany(company.id, expiresAt, now)) {
          results.companiesDeleted += 1;
        }
      } catch (error) {
        console.error(
          `Failed to permanently delete expired company ${company.id}:`,
          error,
        );
        results.failures += 1;
      }
    }
  }

  return results;
}
