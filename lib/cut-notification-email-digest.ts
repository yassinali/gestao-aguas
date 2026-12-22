import { isValidEmail } from "@/lib/email";
import { prisma } from "@/lib/prisma";
import {
  sendCutNotificationDigestEmail,
  type CutNotificationDigestItem,
} from "@/lib/mail";

const TIME_ZONE = "Africa/Maputo";
const BATCH_SIZE = 50;
const MAX_EMAILS_PER_RUN = 2;
const CLAIM_TIMEOUT_MS = 10 * 60 * 1000;

type Company = {
  id: string;
  name: string;
  email: string;
  emailCutNotices: boolean;
  emailCutOrders: boolean;
};

type DigestTask = {
  company: Company;
  kind: "notice" | "order";
};

function getMaputoDate(now: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  const date = `${values.year}-${values.month}-${values.day}`;
  const [year, month, day] = date.split("-").map(Number);
  const start = new Date(Date.UTC(year, month - 1, day) - 2 * 60 * 60 * 1000);
  return {
    date,
    start,
    end: new Date(start.getTime() + 24 * 60 * 60 * 1000),
  };
}

function getMaputoSecondOfDay(now: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return (
    Number(values.hour) * 60 * 60 +
    Number(values.minute) * 60 +
    Number(values.second)
  );
}

function getNoticeItem(notice: {
  id: string;
  debtAmount: { toString(): string };
  createdAt: Date;
  client: { name: string };
  meter: { meterNumber: string; serialNumber: string } | null;
}): CutNotificationDigestItem {
  return {
    id: notice.id,
    clientName: notice.client.name,
    meterNumber: notice.meter?.meterNumber ?? "Não indicado",
    meterSerialNumber: notice.meter?.serialNumber ?? "Não indicado",
    amountMzn: Number(notice.debtAmount),
    createdAt: notice.createdAt,
  };
}

function getOrderItem(order: {
  id: string;
  createdAt: Date;
  client: { name: string };
  meter: { meterNumber: string; serialNumber: string };
}): CutNotificationDigestItem {
  return {
    id: order.id,
    clientName: order.client.name,
    meterNumber: order.meter.meterNumber,
    meterSerialNumber: order.meter.serialNumber,
    createdAt: order.createdAt,
  };
}

async function sendNoticeBatch(
  company: Company,
  now: Date,
) {
  const staleClaim = new Date(Date.now() - CLAIM_TIMEOUT_MS);
  const firstNotice = await prisma.cutNotice.findFirst({
    where: {
      companyId: company.id,
      emailSentAt: null,
      createdAt: { lt: now },
      OR: [{ emailClaimedAt: null }, { emailClaimedAt: { lt: staleClaim } }],
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { createdAt: true },
  });
  if (!firstNotice) return false;
  const { date, start, end } = getMaputoDate(firstNotice.createdAt);
  const notices = await prisma.cutNotice.findMany({
    where: {
      companyId: company.id,
      emailSentAt: null,
      createdAt: { gte: start, lt: end },
      OR: [{ emailClaimedAt: null }, { emailClaimedAt: { lt: staleClaim } }],
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: BATCH_SIZE,
    select: {
      id: true,
      debtAmount: true,
      createdAt: true,
      client: { select: { name: true } },
      meter: { select: { meterNumber: true, serialNumber: true } },
    },
  });
  const claimTime = new Date();
  const claimed = [];
  for (const notice of notices) {
    const result = await prisma.cutNotice.updateMany({
      where: {
        id: notice.id,
        emailSentAt: null,
        OR: [{ emailClaimedAt: null }, { emailClaimedAt: { lt: staleClaim } }],
      },
      data: { emailClaimedAt: claimTime },
    });
    if (result.count === 1) claimed.push(notice);
  }
  if (claimed.length === 0) return false;

  try {
    await sendCutNotificationDigestEmail({
      to: company.email,
      companyName: company.name,
      kind: "notice",
      items: claimed.map(getNoticeItem),
      reportDate: date,
    });
    await prisma.cutNotice.updateMany({
      where: {
        id: { in: claimed.map(({ id }) => id) },
        emailClaimedAt: claimTime,
      },
      data: { emailClaimedAt: null, emailSentAt: new Date() },
    });
    return true;
  } catch (error) {
    await prisma.cutNotice.updateMany({
      where: {
        id: { in: claimed.map(({ id }) => id) },
        emailClaimedAt: claimTime,
      },
      data: { emailClaimedAt: null },
    });
    throw error;
  }
}

async function sendOrderBatch(
  company: Company,
  now: Date,
) {
  const staleClaim = new Date(Date.now() - CLAIM_TIMEOUT_MS);
  const firstOrder = await prisma.cutOrder.findFirst({
    where: {
      companyId: company.id,
      emailSentAt: null,
      createdAt: { lt: now },
      OR: [{ emailClaimedAt: null }, { emailClaimedAt: { lt: staleClaim } }],
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { createdAt: true },
  });
  if (!firstOrder) return false;
  const { date, start, end } = getMaputoDate(firstOrder.createdAt);
  const orders = await prisma.cutOrder.findMany({
    where: {
      companyId: company.id,
      emailSentAt: null,
      createdAt: { gte: start, lt: end },
      OR: [{ emailClaimedAt: null }, { emailClaimedAt: { lt: staleClaim } }],
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: BATCH_SIZE,
    select: {
      id: true,
      createdAt: true,
      client: { select: { name: true } },
      meter: { select: { meterNumber: true, serialNumber: true } },
    },
  });
  const claimTime = new Date();
  const claimed = [];
  for (const order of orders) {
    const result = await prisma.cutOrder.updateMany({
      where: {
        id: order.id,
        emailSentAt: null,
        OR: [{ emailClaimedAt: null }, { emailClaimedAt: { lt: staleClaim } }],
      },
      data: { emailClaimedAt: claimTime },
    });
    if (result.count === 1) claimed.push(order);
  }
  if (claimed.length === 0) return false;

  try {
    await sendCutNotificationDigestEmail({
      to: company.email,
      companyName: company.name,
      kind: "order",
      items: claimed.map(getOrderItem),
      reportDate: date,
    });
    await prisma.cutOrder.updateMany({
      where: {
        id: { in: claimed.map(({ id }) => id) },
        emailClaimedAt: claimTime,
      },
      data: { emailClaimedAt: null, emailSentAt: new Date() },
    });
    return true;
  } catch (error) {
    await prisma.cutOrder.updateMany({
      where: {
        id: { in: claimed.map(({ id }) => id) },
        emailClaimedAt: claimTime,
      },
      data: { emailClaimedAt: null },
    });
    throw error;
  }
}

export async function sendCutNotificationEmailDigests() {
  const now = new Date();
  const settings = await prisma.platformPlanSettings.findUnique({
    where: { id: "global" },
    select: {
      cutEmailStartMinute: true,
      cutEmailEndMinute: true,
      cutEmailDelaySeconds: true,
    },
  });
  if (!settings) {
    throw new Error("As configurações de envio dos relatórios não existem.");
  }

  const currentSecond = getMaputoSecondOfDay(now);
  const startSecond = settings.cutEmailStartMinute * 60;
  const endSecond = settings.cutEmailEndMinute * 60;
  if (
    currentSecond < startSecond ||
    currentSecond >= endSecond
  ) {
    return { sent: 0, failures: 0, skipped: true };
  }

  const companies = await prisma.company.findMany({
    where: {
      OR: [{ emailCutNotices: true }, { emailCutOrders: true }],
    },
    orderBy: [{ id: "asc" }],
    select: {
      id: true,
      name: true,
      email: true,
      emailCutNotices: true,
      emailCutOrders: true,
    },
  });
  const tasks: DigestTask[] = [];
  let failures = 0;
  for (const company of companies) {
    if (!isValidEmail(company.email)) {
      console.error(`Invalid digest recipient configured for company ${company.id}.`);
      failures += 1;
      continue;
    }
    if (company.emailCutNotices) tasks.push({ company, kind: "notice" });
    if (company.emailCutOrders) tasks.push({ company, kind: "order" });
  }
  if (tasks.length === 0) return { sent: 0, failures };

  const minuteOffset = Math.max(
    0,
    Math.floor((currentSecond - startSecond) / 60),
  );
  const firstTask = (minuteOffset * MAX_EMAILS_PER_RUN) % tasks.length;
  let sent = 0;
  let attempted = 0;
  let visited = 0;
  for (
    let index = firstTask;
    visited < tasks.length && attempted < MAX_EMAILS_PER_RUN;
    index = (index + 1) % tasks.length
  ) {
    if (getMaputoSecondOfDay(new Date()) >= endSecond) break;
    visited += 1;
    attempted += 1;
    const task = tasks[index];
    try {
      const didSend =
        task.kind === "notice"
          ? await sendNoticeBatch(task.company, now)
          : await sendOrderBatch(task.company, now);
      if (didSend) {
        sent += 1;
      }
    } catch (error) {
      failures += 1;
      console.error(
        `Failed to send ${task.kind} digest for company ${task.company.id}:`,
        error,
      );
    }
    if (attempted < MAX_EMAILS_PER_RUN) {
      const secondsUntilEnd = endSecond - getMaputoSecondOfDay(new Date());
      if (secondsUntilEnd <= settings.cutEmailDelaySeconds) break;
      await new Promise((resolve) =>
        setTimeout(resolve, settings.cutEmailDelaySeconds * 1000),
      );
    }
  }
  return { sent, failures, skipped: false };
}
