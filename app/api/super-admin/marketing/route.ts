import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createMarketingUnsubscribeToken, escapeMarketingHtml } from "@/lib/marketing";
import { isSuperAdminEmail } from "@/lib/super-admin";
import { isValidEmail } from "@/lib/email";
import { resend } from "@/lib/resend";
import { NextResponse } from "next/server";

export const maxDuration = 60;

const MAX_CAMPAIGN_RECIPIENTS = 500;
const RESEND_BATCH_SIZE = 100;

const eligibleAdminWhere = {
  role: "ADMIN" as const,
  companyId: { not: null },
  emailVerified: true,
  marketingEmailOptIn: true,
  marketingEmailOptOutAt: null,
};

async function requireSuperAdmin(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  return session && isSuperAdminEmail(session.user.email) ? session : null;
}

export async function GET(request: Request) {
  if (!(await requireSuperAdmin(request))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  const optedInAdmins = await prisma.user.findMany({
    where: eligibleAdminWhere,
    orderBy: [{ company: { name: "asc" } }, { name: "asc" }, { id: "asc" }],
    select: {
      id: true,
      name: true,
      email: true,
      company: { select: { name: true } },
    },
  });

  const recipients = optedInAdmins
    .filter((user) => isValidEmail(user.email))
    .map((user) => ({
      id: user.id,
      name: user.name,
      email: user.email,
      companyName: user.company?.name ?? "Empresa",
    }));

  return NextResponse.json(
    {
      recipients,
      invalidEmailCount: optedInAdmins.length - recipients.length,
      maximumRecipients: MAX_CAMPAIGN_RECIPIENTS,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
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

  if (
    typeof body !== "object" ||
    body === null ||
    !("mode" in body) ||
    (body.mode !== "all" && body.mode !== "selected") ||
    !("subject" in body) ||
    typeof body.subject !== "string" ||
    !("message" in body) ||
    typeof body.message !== "string" ||
    !("campaignId" in body) ||
    typeof body.campaignId !== "string" ||
    !/^[\da-f-]{36}$/i.test(body.campaignId)
  ) {
    return NextResponse.json({ error: "Dados de campanha inválidos." }, { status: 400 });
  }

  const subject = body.subject.replace(/[\r\n]+/g, " ").trim();
  const message = body.message.trim();
  if (!subject || subject.length > 180 || !message || message.length > 10000) {
    return NextResponse.json(
      { error: "Indique um assunto e uma mensagem (máximo de 10.000 caracteres)." },
      { status: 400 },
    );
  }

  let selectedIds: string[] | undefined;
  if (body.mode === "selected") {
    const rawUserIds = "userIds" in body ? body.userIds : undefined;
    if (
      !Array.isArray(rawUserIds) ||
      rawUserIds.length === 0 ||
      rawUserIds.some((id) => typeof id !== "string") ||
      rawUserIds.length > MAX_CAMPAIGN_RECIPIENTS
    ) {
      return NextResponse.json(
        { error: "Seleccione pelo menos um administrador, até ao limite da campanha." },
        { status: 400 },
      );
    }

    const ids = rawUserIds.filter((id): id is string => typeof id === "string");
    selectedIds = [...new Set(ids)];
    if (selectedIds.length !== rawUserIds.length) {
      return NextResponse.json(
        { error: "A lista de destinatários contém duplicados." },
        { status: 400 },
      );
    }
  }

  const optedInAdmins = await prisma.user.findMany({
    where: {
      ...eligibleAdminWhere,
      ...(selectedIds ? { id: { in: selectedIds } } : {}),
    },
    orderBy: [{ company: { name: "asc" } }, { name: "asc" }, { id: "asc" }],
    select: {
      id: true,
      name: true,
      email: true,
    },
  });

  if (selectedIds && optedInAdmins.length !== selectedIds.length) {
    return NextResponse.json(
      { error: "Um ou mais administradores já não estão autorizados a receber campanhas." },
      { status: 409 },
    );
  }

  const recipients = optedInAdmins.filter((user) => isValidEmail(user.email));
  if (selectedIds && recipients.length !== selectedIds.length) {
    return NextResponse.json(
      { error: "Um ou mais administradores já não têm um e-mail válido." },
      { status: 409 },
    );
  }
  if (recipients.length === 0) {
    return NextResponse.json(
      { error: "Não existem administradores com consentimento e e-mail válido." },
      { status: 400 },
    );
  }
  if (recipients.length > MAX_CAMPAIGN_RECIPIENTS) {
    return NextResponse.json(
      {
        error: `A campanha tem ${recipients.length} destinatários; o limite é ${MAX_CAMPAIGN_RECIPIENTS}. Seleccione um grupo menor.`,
      },
      { status: 400 },
    );
  }

  const origin = new URL(request.url).origin;
  const from =
    process.env.RESEND_MARKETING_FROM_EMAIL ||
    process.env.RESEND_FROM_EMAIL ||
    "AquaFlow <noreply@mail.aquaflowmz.space>";
  const replyTo =
    process.env.RESEND_REPLY_TO_EMAIL || "mufamaju.ali@aquaflowmz.space";
  const escapedSubject = escapeMarketingHtml(subject);
  const escapedMessage = escapeMarketingHtml(message).replace(/\r?\n/g, "<br>");
  let acceptedCount = 0;

  try {
    const batches = [];
    for (let index = 0; index < recipients.length; index += RESEND_BATCH_SIZE) {
      batches.push(recipients.slice(index, index + RESEND_BATCH_SIZE));
    }

    for (const [batchIndex, batch] of batches.entries()) {
      const emails = batch.map((recipient) => {
        const token = createMarketingUnsubscribeToken(recipient.id);
        const unsubscribeUrl = new URL(
          `/api/marketing/unsubscribe?token=${encodeURIComponent(token)}`,
          origin,
        ).toString();
        const safeUnsubscribeUrl = escapeMarketingHtml(unsubscribeUrl);

        return {
          from,
          to: recipient.email,
          replyTo,
          subject,
          text: `${message}\n\n---\nPara deixar de receber e-mails de marketing da AquaFlow, aceda a: ${unsubscribeUrl}`,
          html: `<div style="max-width:600px;margin:0 auto;padding:28px;font-family:Arial,sans-serif;line-height:1.6;color:#1f2937"><h2 style="color:#176b4d">${escapedSubject}</h2><p>Exmo(a). ${escapeMarketingHtml(recipient.name)},</p><p>${escapedMessage}</p><hr style="border:0;border-top:1px solid #e5e7eb;margin:28px 0 16px"><p style="font-size:13px;color:#64748b">Esta mensagem foi enviada pela AquaFlow. <a href="${safeUnsubscribeUrl}" style="color:#176b4d">Cancelar a subscrição</a>.</p></div>`,
          headers: {
            "List-Unsubscribe": `<${unsubscribeUrl}>`,
            "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
          },
        };
      });

      const result = await resend.batch.send(emails, {
        idempotencyKey: `${body.campaignId}-${batchIndex}`,
      });
      if (result.error) {
        console.error("Resend rejeitou um lote de e-mail marketing:", result.error);
        return NextResponse.json(
          {
            error: "O Resend não aceitou um lote da campanha.",
            acceptedCount,
          },
          { status: 502 },
        );
      }

      const batchAcceptedCount = result.data?.data.length ?? 0;
      acceptedCount += batchAcceptedCount;
      if (batchAcceptedCount !== batch.length) {
        return NextResponse.json(
          {
            error: `O Resend aceitou ${batchAcceptedCount} de ${batch.length} mensagens neste lote.`,
            acceptedCount,
          },
          { status: 502 },
        );
      }
    }

    return NextResponse.json({ acceptedCount });
  } catch (error) {
    console.error("Falha ao enviar campanha de marketing:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Não foi possível concluir o envio da campanha.",
        acceptedCount,
      },
      { status: 502 },
    );
  }
}
