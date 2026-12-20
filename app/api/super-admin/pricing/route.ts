import { auth } from "@/lib/auth";
import { escapeMarketingHtml } from "@/lib/marketing";
import { prisma } from "@/lib/prisma";
import { isSuperAdminEmail } from "@/lib/super-admin";
import { isValidEmail } from "@/lib/email";
import { resend } from "@/lib/resend";
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";

const SETTINGS_ID = "global";
const MAX_SELECTED_COMPANIES = 5000;
const EMAIL_BATCH_SIZE = 100;
const MAX_PRICE_MZN = 9_999_999_999.99;
const MAX_PROMO_REGISTRATIONS = 2_147_483_647;

export const maxDuration = 60;

async function requireSuperAdmin(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  return session && isSuperAdminEmail(session.user.email);
}

function isValidPrice(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value > 0 &&
    value <= MAX_PRICE_MZN &&
    Math.abs(value * 100 - Math.round(value * 100)) < 1e-7
  );
}

function isValidPromoRegistrationLimit(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= MAX_PROMO_REGISTRATIONS
  );
}

function serializeSettings(settings: {
  planPriceMzn: Prisma.Decimal;
  trialDurationDays: number;
  promoEnabled: boolean;
  promoPriceMzn: Prisma.Decimal | null;
  promoStartsAt: Date | null;
  promoEndsAt: Date | null;
  promoMaxRegistrations: number | null;
  promoRegistrationsClaimed: number;
}) {
  return {
    planPriceMzn: Number(settings.planPriceMzn),
    trialDurationDays: settings.trialDurationDays,
    promoEnabled: settings.promoEnabled,
    promoPriceMzn:
      settings.promoPriceMzn === null ? null : Number(settings.promoPriceMzn),
    promoStartsAt: settings.promoStartsAt,
    promoEndsAt: settings.promoEndsAt,
    promoMaxRegistrations: settings.promoMaxRegistrations,
    promoRegistrationsClaimed: settings.promoRegistrationsClaimed,
  };
}

async function deliverPriceChangeNotice(scheduleId: string) {
  const schedule = await prisma.scheduledPlanPriceChange.findUnique({
    where: { id: scheduleId },
  });
  if (!schedule) {
    return NextResponse.json({ error: "A alteração agendada não existe." }, { status: 404 });
  }
  if (schedule.notificationSentAt) {
    return NextResponse.json({
      scheduleId,
      acceptedCount: schedule.emailsSent,
      alreadySent: true,
    });
  }

  const recipientIds = Array.isArray(schedule.targetCompanyIds)
    ? schedule.targetCompanyIds.filter(
        (id): id is string => typeof id === "string",
      )
    : [];
  const allRecipients = await prisma.company.findMany({
    where: { id: { in: recipientIds } },
    orderBy: { id: "asc" },
    select: { id: true, name: true, email: true },
  });
  if (allRecipients.length !== recipientIds.length) {
    return NextResponse.json(
      { error: "Não foi possível localizar todas as empresas destinatárias.", scheduleId },
      { status: 409 },
    );
  }

  const invalidEmails = allRecipients.filter(({ email }) => !isValidEmail(email));
  if (invalidEmails.length) {
    return NextResponse.json(
      {
        error: `${invalidEmails.length} empresa(s) não têm um endereço de e-mail válido.`,
        scheduleId,
      },
      { status: 409 },
    );
  }

  const from =
    process.env.RESEND_FROM_EMAIL ||
    "AquaFlow <noreply@mail.aquaflowmz.space>";
  const replyTo =
    process.env.RESEND_REPLY_TO_EMAIL || "mufamaju.ali@aquaflowmz.space";
  const sentCompanyIds = Array.isArray(schedule.emailsSentCompanyIds)
    ? schedule.emailsSentCompanyIds.filter(
        (id): id is string => typeof id === "string",
      )
    : [];
  const sentCompanyIdSet = new Set(sentCompanyIds);
  const recipients = allRecipients.filter(
    ({ id }) => !sentCompanyIdSet.has(id),
  );
  let acceptedCount = sentCompanyIdSet.size;
  const batches = [];
  for (let index = 0; index < recipients.length; index += EMAIL_BATCH_SIZE) {
    batches.push(recipients.slice(index, index + EMAIL_BATCH_SIZE));
  }

  try {
    for (const [batchIndex, batch] of batches.entries()) {
      const emails = batch.map((recipient) => {
        const body = schedule.emailBody.replaceAll(
          "{{empresa}}",
          recipient.name,
        );
        const safeBody = escapeMarketingHtml(body).replace(/\r?\n/g, "<br>");
        const safeSubject = escapeMarketingHtml(schedule.emailSubject);
        const safeName = escapeMarketingHtml(recipient.name);
        return {
          from,
          to: recipient.email,
          replyTo,
          subject: schedule.emailSubject,
          text: body,
          html: `<div style="max-width:600px;margin:0 auto;padding:28px;font-family:Arial,sans-serif;line-height:1.6;color:#1f2937"><h2 style="color:#176b4d">${safeSubject}</h2><p>Exmo(a). ${safeName},</p><p>${safeBody}</p><p style="font-size:13px;color:#64748b">Esta mensagem informa sobre uma alteração ao preço do plano AquaFlow.</p></div>`,
        };
      });

      const batchCompanyIds = batch.map(({ id }) => id);
      const result = await resend.batch.send(emails, {
        idempotencyKey: `${schedule.id}-price-notice-${batchIndex}-${batchCompanyIds[0]}`,
      });
      if (result.error) {
        console.error("Resend rejeitou avisos de alteração de preço:", result.error);
        return NextResponse.json(
          {
            error: "O serviço de e-mail não aceitou um lote.",
            scheduleId,
            acceptedCount,
          },
          { status: 502 },
        );
      }

      const batchAcceptedCount = result.data?.data.length ?? 0;
      acceptedCount += batchAcceptedCount;
      const newlySentCompanyIds = batchCompanyIds.slice(
        0,
        batchAcceptedCount,
      );
      sentCompanyIds.push(...newlySentCompanyIds);
      await prisma.scheduledPlanPriceChange.update({
        where: { id: schedule.id },
        data: {
          emailsSent: sentCompanyIds.length,
          emailsSentCompanyIds: sentCompanyIds,
        },
      });
      if (batchAcceptedCount !== batch.length) {
        return NextResponse.json(
          {
            error: `O serviço aceitou ${batchAcceptedCount} de ${batch.length} mensagens neste lote.`,
            scheduleId,
            acceptedCount,
          },
          { status: 502 },
        );
      }
    }

    await prisma.scheduledPlanPriceChange.update({
      where: { id: schedule.id },
      data: { notificationSentAt: new Date() },
    });
    return NextResponse.json({ scheduleId, acceptedCount });
  } catch (error) {
    console.error("Falha ao enviar avisos de alteração de preço:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Não foi possível enviar os avisos.",
        scheduleId,
        acceptedCount,
      },
      { status: 502 },
    );
  }
}

export async function GET(request: Request) {
  if (!(await requireSuperAdmin(request))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  const [settings, changes] = await Promise.all([
    prisma.platformPlanSettings.findUnique({ where: { id: SETTINGS_ID } }),
    prisma.scheduledPlanPriceChange.findMany({
      where: { appliedAt: null },
      orderBy: { effectiveAt: "asc" },
      select: {
        id: true,
        newPriceMzn: true,
        effectiveAt: true,
        targetMode: true,
        emailsSent: true,
        notificationSentAt: true,
        appliedAt: true,
        targetCompanyIds: true,
      },
    }),
  ]);
  if (!settings) {
    return NextResponse.json(
      { error: "As definições globais de preços ainda não foram inicializadas." },
      { status: 503 },
    );
  }

  return NextResponse.json(
    {
      settings: serializeSettings(settings),
      scheduledChanges: changes.map((change) => ({
        ...change,
        newPriceMzn: Number(change.newPriceMzn),
        targetCount: Array.isArray(change.targetCompanyIds)
          ? change.targetCompanyIds.length
          : 0,
      })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function PUT(request: Request) {
  if (!(await requireSuperAdmin(request))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  }
  if (typeof body !== "object" || body === null) {
    return NextResponse.json({ error: "Definições inválidas." }, { status: 400 });
  }

  const data = body as Record<string, unknown>;
  const planPriceMzn = data.planPriceMzn;
  const trialDurationDays = data.trialDurationDays;
  const promoEnabled = data.promoEnabled;
  const promoPriceMzn = data.promoPriceMzn;
  const promoMaxRegistrations = data.promoMaxRegistrations;
  const promoStartsAt =
    typeof data.promoStartsAt === "string" ? new Date(data.promoStartsAt) : null;
  const promoEndsAt =
    typeof data.promoEndsAt === "string" ? new Date(data.promoEndsAt) : null;

  if (typeof promoEnabled !== "boolean") {
    return NextResponse.json(
      { error: "Indique se o preço promocional está activo." },
      { status: 400 },
    );
  }
  if (
    typeof trialDurationDays !== "number" ||
    !Number.isInteger(trialDurationDays) ||
    trialDurationDays < 1 ||
    trialDurationDays > 365
  ) {
    return NextResponse.json(
      { error: "O período de teste deve ser um número inteiro entre 1 e 365 dias." },
      { status: 400 },
    );
  }
  if (promoEnabled && !isValidPromoRegistrationLimit(promoMaxRegistrations)) {
    return NextResponse.json(
      {
        error:
          "O número máximo de registos deve ser um número inteiro entre 1 e 2 147 483 647.",
      },
      { status: 400 },
    );
  }
  if (
    !isValidPrice(planPriceMzn) ||
    (promoEnabled &&
      (!isValidPrice(promoPriceMzn) ||
        !promoStartsAt ||
        !Number.isFinite(promoStartsAt.getTime()) ||
        !promoEndsAt ||
        !Number.isFinite(promoEndsAt.getTime()) ||
        promoStartsAt >= promoEndsAt))
  ) {
    return NextResponse.json(
      { error: "Indique preços válidos e um intervalo promocional válido." },
      { status: 400 },
    );
  }
  const validPromoMaxRegistrations = promoEnabled
    ? Number(promoMaxRegistrations)
    : null;

  const existing = await prisma.platformPlanSettings.findUnique({
    where: { id: SETTINGS_ID },
  });
  if (!existing) {
    return NextResponse.json(
      { error: "As definições globais de preços ainda não foram inicializadas." },
      { status: 503 },
    );
  }
  const campaignChanged =
    existing.promoEnabled !== promoEnabled ||
    (promoEnabled &&
      Number(existing.promoPriceMzn) !== Number(promoPriceMzn)) ||
    existing.promoStartsAt?.toISOString() !==
      (promoEnabled ? promoStartsAt?.toISOString() : undefined) ||
    existing.promoEndsAt?.toISOString() !==
      (promoEnabled ? promoEndsAt?.toISOString() : undefined) ||
    existing.promoMaxRegistrations !==
      validPromoMaxRegistrations;

  const updated = await prisma.platformPlanSettings.update({
    where: { id: SETTINGS_ID },
    data: {
      planPriceMzn: new Prisma.Decimal(planPriceMzn),
      trialDurationDays,
      promoEnabled,
      promoPriceMzn:
        promoEnabled && isValidPrice(promoPriceMzn)
          ? new Prisma.Decimal(promoPriceMzn)
          : null,
      promoStartsAt: promoEnabled ? promoStartsAt : null,
      promoEndsAt: promoEnabled ? promoEndsAt : null,
      promoMaxRegistrations: validPromoMaxRegistrations,
      ...(campaignChanged && { promoRegistrationsClaimed: 0 }),
    },
  });

  return NextResponse.json({ settings: serializeSettings(updated) });
}

export async function POST(request: Request) {
  if (!(await requireSuperAdmin(request))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  }
  if (typeof body !== "object" || body === null) {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }
  const data = body as Record<string, unknown>;

  if (typeof data.scheduleId === "string") {
    return deliverPriceChangeNotice(data.scheduleId);
  }

  const price = data.newPriceMzn;
  const effectiveAt =
    typeof data.effectiveAt === "string" ? new Date(data.effectiveAt) : null;
  const targetMode = data.targetMode;
  const emailSubject =
    typeof data.emailSubject === "string"
      ? data.emailSubject.replace(/[\r\n]+/g, " ").trim()
      : "";
  const emailBody =
    typeof data.emailBody === "string" ? data.emailBody.trim() : "";
  const rawIds = data.companyIds;
  const companyIds =
    Array.isArray(rawIds) && rawIds.every((id) => typeof id === "string")
      ? [...new Set(rawIds as string[])]
      : [];
  if (
    targetMode === "SELECTED" &&
    Array.isArray(rawIds) &&
    companyIds.length !== rawIds.length
  ) {
    return NextResponse.json(
      { error: "A lista de empresas seleccionadas contém duplicados." },
      { status: 400 },
    );
  }

  if (
    !isValidPrice(price) ||
    !effectiveAt ||
    !Number.isFinite(effectiveAt.getTime()) ||
    effectiveAt.getTime() <= Date.now() ||
    (targetMode !== "ALL" && targetMode !== "SELECTED") ||
    !emailSubject ||
    emailSubject.length > 180 ||
    !emailBody ||
    emailBody.length > 10000 ||
    (targetMode === "SELECTED" &&
      (companyIds.length === 0 || companyIds.length > MAX_SELECTED_COMPANIES))
  ) {
    return NextResponse.json(
      { error: "Preencha um preço, data, destinatários e email válidos." },
      { status: 400 },
    );
  }

  const recipients = await prisma.company.findMany({
    where: targetMode === "SELECTED" ? { id: { in: companyIds } } : {},
    orderBy: { id: "asc" },
    select: { id: true, email: true },
  });
  if (
    recipients.length === 0 ||
    (targetMode === "SELECTED" && recipients.length !== companyIds.length)
  ) {
    return NextResponse.json(
      { error: "Seleccione empresas existentes para receber o aviso." },
      { status: 400 },
    );
  }
  if (recipients.some(({ email }) => !isValidEmail(email))) {
    return NextResponse.json(
      { error: "Todas as empresas destinatárias precisam de um email válido." },
      { status: 400 },
    );
  }

  const schedule = await prisma.scheduledPlanPriceChange.create({
    data: {
      newPriceMzn: new Prisma.Decimal(price),
      effectiveAt,
      targetMode,
      targetCompanyIds: recipients.map(({ id }) => id),
      emailSubject,
      emailBody,
    },
    select: { id: true },
  });

  return deliverPriceChangeNotice(schedule.id);
}
