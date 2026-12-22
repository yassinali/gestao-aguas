import { createHash } from "node:crypto";
import { resend } from "./resend";
import { createMarketingUnsubscribeKey } from "./marketing";

interface SendOtpParams {
  to: string;
  customerName: string;
  code: string;
  expiresInMinutes?: number;
}

const supportEmail =
  process.env.RESEND_REPLY_TO_EMAIL ?? "mufamaju.ali@aquaflowmz.space";

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character];
  });
}

function getAppUrl(path = "/auth/sign-in") {
  const appOrigin = new URL(
    process.env.NEXT_PUBLIC_BETTER_AUTH_URL ?? "https://www.aquaflowmz.space",
  ).origin;
  return new URL(path, appOrigin).toString();
}

function emailFooterHtml(registrationNotice = false) {
  const signInUrl = escapeHtml(getAppUrl());
  const safeSupportEmail = escapeHtml(supportEmail);
  const registrationText = registrationNotice
    ? "Recebeu esta mensagem por estar registado na plataforma."
    : "Esta mensagem foi enviada automaticamente pela plataforma.";

  return `
    <hr style="border: 0; border-top: 1px solid #e5e7eb; margin: 28px 0 16px;" />
    <p style="font-size: 12px; color: #94a3b8;">
      ${registrationText}
      Para aceder ao sistema, <a href="${signInUrl}" style="color: #64748b;">visite https://www.aquaflowmz.space</a>.
    </p>
    <p style="font-size: 12px; color: #94a3b8;">
      Precisa de ajuda? Contacte-nos através de
      <a href="mailto:${safeSupportEmail}" style="color: #64748b;">${safeSupportEmail}</a>.
    </p>
    <p style="font-size: 12px; color: #94a3b8;">
      © ${new Date().getFullYear()} AquaFlow. Todos os direitos reservados.
    </p>
  `;
}

function emailFooterText(registrationNotice = false) {
  return [
    "",
    "AquaFlow — Gestão de Água",
    registrationNotice
      ? "Recebeu esta mensagem por estar registado na plataforma."
      : "Esta mensagem foi enviada automaticamente pela plataforma.",
    `Iniciar sessão: ${getAppUrl()}`,
    `Apoio: ${supportEmail}`,
    `© ${new Date().getFullYear()} AquaFlow. Todos os direitos reservados.`,
  ].join("\n");
}

export async function sendOtpEmail({
  to,
  customerName,
  code,
  expiresInMinutes = 10,
}: SendOtpParams) {
  const from =
    process.env.RESEND_OTP_FROM_EMAIL ?? "AquaFlow <noreply@mail.aquaflowmz.space>";
  const safeCustomerName = escapeHtml(customerName);
  const safeCode = escapeHtml(code);
  const signInUrl = getAppUrl();
  const safeSignInUrl = escapeHtml(signInUrl);

  const { data, error } = await resend.emails.send({
    from,
    to,
    replyTo: supportEmail,
    subject: `Código de verificação AquaFlow: ${code}`,
    html: `
      <div style="max-width: 600px; margin: 0 auto; padding: 28px; font-family: Arial, sans-serif; line-height: 1.6; color: #1f2937;">
        <h2 style="color: #176b4d;">Confirmação de acesso à AquaFlow</h2>
        <p>Exmo(a). ${safeCustomerName},</p>
        <p>Foi solicitado um código de verificação para a sua conta AquaFlow. Introduza o código abaixo na página de início de sessão:</p>
        <p style="margin: 24px 0; font-size: 28px; font-weight: bold; letter-spacing: 6px; color: #176b4d;">${safeCode}</p>
        <p>Por segurança, este código expira em ${expiresInMinutes} minutos e só pode ser utilizado uma vez.</p>
        <p style="margin: 24px 0;">
          <a href="${safeSignInUrl}" style="display: inline-block; padding: 12px 20px; border-radius: 6px; background: #176b4d; color: #fff; text-decoration: none; font-weight: bold;">
            Abrir página de início de sessão
          </a>
        </p>
        <p style="font-size: 13px; color: #64748b;">Se não solicitou este código, ignore esta mensagem e não o partilhe com ninguém.</p>
        ${emailFooterHtml()}
      </div>
    `,
    text: `Exmo(a). ${customerName}, o seu código de verificação AquaFlow é ${code}. Introduza-o na página de início de sessão: ${signInUrl}. O código expira em ${expiresInMinutes} minutos e só pode ser utilizado uma vez. Se não solicitou este código, ignore esta mensagem e não o partilhe com ninguém.${emailFooterText()}`,
  });

  if (error) {
    throw new Error(`Falha ao enviar OTP via Resend: ${error.message}`);
  }

  return data;
}

interface SendPasswordResetParams {
  to: string;
  customerName: string;
  resetUrl: string;
}

export async function sendPasswordResetEmail({
  to,
  customerName,
  resetUrl,
}: SendPasswordResetParams) {
  const from =
    process.env.RESEND_OTP_FROM_EMAIL ?? "AquaFlow <noreply@mail.aquaflowmz.space>";
  const safeCustomerName = escapeHtml(customerName);
  const safeResetUrl = escapeHtml(resetUrl);

  const { data, error } = await resend.emails.send({
    from,
    to,
    replyTo: supportEmail,
    subject: "AquaFlow | Redefinição da palavra-passe",
    html: `
      <div style="max-width: 600px; margin: 0 auto; padding: 28px; font-family: Arial, sans-serif; line-height: 1.6; color: #1f2937;">
        <h2 style="color: #176b4d;">Redefinição da palavra-passe</h2>
        <p>Exmo(a). ${safeCustomerName},</p>
        <p>Recebemos um pedido para redefinir a palavra-passe associada à sua conta AquaFlow.</p>
        <p>Para criar uma nova palavra-passe, utilize o botão abaixo. O link é válido durante uma hora.</p>
        <p style="margin: 24px 0;">
          <a href="${safeResetUrl}" style="display: inline-block; padding: 12px 20px; border-radius: 6px; background: #176b4d; color: #fff; text-decoration: none; font-weight: bold;">
            Redefinir palavra-passe
          </a>
        </p>
        <p style="font-size: 13px; color: #64748b;">Se não solicitou esta alteração, ignore esta mensagem. A sua palavra-passe actual continuará válida.</p>
        ${emailFooterHtml()}
      </div>
    `,
    text: `Exmo(a). ${customerName}, recebemos um pedido para redefinir a palavra-passe da sua conta AquaFlow. Aceda ao link abaixo, válido durante uma hora: ${resetUrl}. Se não solicitou esta alteração, ignore esta mensagem.${emailFooterText()}`,
  });

  if (error) {
    throw new Error(`Falha ao enviar o link de redefinição via Resend: ${error.message}`);
  }

  return data;
}

interface SendWelcomeEmailParams {
  to: string;
  recipientName: string;
  userId: string;
}

export async function sendWelcomeEmail({
  to,
  recipientName,
  userId,
}: SendWelcomeEmailParams) {
  const from =
    process.env.RESEND_FROM_EMAIL ?? "AquaFlow <noreply@mail.aquaflowmz.space>";
  const safeRecipientName = escapeHtml(recipientName);
  const onboardingUrl = escapeHtml(getAppUrl("/onboarding"));
  const siteUrl = escapeHtml(getAppUrl("/"));
  const unsubscribeKey = await createMarketingUnsubscribeKey(userId);
  const unsubscribeUrl = escapeHtml(
    getAppUrl(`/marketing/unsubscribe/${unsubscribeKey}`),
  );

  const { data, error } = await resend.emails.send({
    from,
    to,
    replyTo: supportEmail,
    subject: "Faltam poucos passos para começar",
    html: `
      <div style="max-width: 600px; margin: 0 auto; padding: 28px; font-family: Arial, sans-serif; line-height: 1.6; color: #1f2937;">
        <p style="margin: 0 0 8px; color: #176b4d; font-size: 13px; font-weight: bold; text-transform: uppercase;">Bem-vindo</p>
        <h1 style="margin: 0 0 18px; font-size: 26px; line-height: 1.25; color: #111827;">Faltam poucos passos para começar</h1>
        <p>Exmo(a). ${safeRecipientName},</p>
        <p>A conta foi criada com sucesso. O próximo passo é concluir a configuração inicial da empresa e preparar o sistema para emitir facturas, organizar cobranças e acompanhar pagamentos.</p>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin: 20px 0; border-collapse: collapse;">
          <tr>
            <td style="width: 50%; padding: 14px; border: 1px solid #e5e7eb; border-radius: 8px; vertical-align: top;">
              <strong style="color: #176b4d;">Configure a empresa</strong>
              <p style="margin: 6px 0 0; font-size: 14px; color: #475569;">Adicione dados gerais, preços, regras de facturação e métodos de pagamento.</p>
            </td>
            <td style="width: 12px;"></td>
            <td style="width: 50%; padding: 14px; border: 1px solid #e5e7eb; border-radius: 8px; vertical-align: top;">
              <strong style="color: #176b4d;">Comece a operar</strong>
              <p style="margin: 6px 0 0; font-size: 14px; color: #475569;">Após a configuração, poderá registar clientes, contadores e leituras.</p>
            </td>
          </tr>
        </table>
        <p style="margin: 24px 0;">
          <a href="${onboardingUrl}" style="display: inline-block; padding: 13px 22px; border-radius: 6px; background: #176b4d; color: #ffffff !important; text-decoration: none; font-weight: bold;">
            Concluir configuração
          </a>
        </p>
        <p style="font-size: 14px; color: #475569;">
          A configuração demora apenas alguns minutos e permite que as regras do sistema sejam adaptadas à sua operação.
        </p>
        ${emailFooterHtml(true)}
        <p style="font-size: 12px; color: #94a3b8;">
          Site oficial: <a href="${siteUrl}" style="color: #64748b;">https://www.aquaflowmz.space</a>
        </p>
        <p style="font-size: 11px; color: #94a3b8;">
          Recebeu esta mensagem porque o consentimento para e-mails informativos está activo.
          <a href="${unsubscribeUrl}" style="color: #64748b;">Cancelar e-mails de marketing</a>.
        </p>
      </div>
    `,
    text: `Faltam poucos passos para começar.\n\nExmo(a). ${recipientName}, a conta foi criada com sucesso. Conclua a configuração da empresa para preparar os dados gerais, preços, regras de facturação e pagamentos: ${getAppUrl("/onboarding")}.\n\nApós a configuração, será possível registar clientes, contadores e leituras, emitir facturas e acompanhar cobranças.\n\nCancelar e-mails de marketing: ${getAppUrl(`/marketing/unsubscribe/${unsubscribeKey}`)}.${emailFooterText(true)}`,
  });

  if (error) {
    throw new Error(`Falha ao enviar o e-mail de boas-vindas via Resend: ${error.message}`);
  }

  return data;
}

interface SendOnboardingCompletedEmailParams {
  to: string;
  recipientName: string;
  companyName: string;
  userId: string;
}

export async function sendOnboardingCompletedEmail({
  to,
  recipientName,
  companyName,
  userId,
}: SendOnboardingCompletedEmailParams) {
  const from =
    process.env.RESEND_FROM_EMAIL ?? "AquaFlow <noreply@mail.aquaflowmz.space>";
  const safeRecipientName = escapeHtml(recipientName);
  const safeCompanyName = escapeHtml(companyName);
  const dashboardUrl = escapeHtml(getAppUrl("/dashboard"));
  const siteUrl = escapeHtml(getAppUrl("/"));
  const unsubscribeKey = await createMarketingUnsubscribeKey(userId);
  const unsubscribeUrl = escapeHtml(
    getAppUrl(`/marketing/unsubscribe/${unsubscribeKey}`),
  );

  const { data, error } = await resend.emails.send({
    from,
    to,
    replyTo: supportEmail,
    subject: "Configuração concluída — próximos passos essenciais",
    html: `
      <div style="max-width: 600px; margin: 0 auto; padding: 28px; font-family: Arial, sans-serif; line-height: 1.6; color: #1f2937;">
        <p style="margin: 0 0 8px; color: #176b4d; font-size: 13px; font-weight: bold; text-transform: uppercase;">Configuração concluída</p>
        <h1 style="margin: 0 0 18px; font-size: 26px; line-height: 1.25; color: #111827;">${safeCompanyName} está pronta para operar</h1>
        <p>Exmo(a). ${safeRecipientName},</p>
        <p>A configuração inicial foi concluída. Os dados de preços, facturação, pagamentos e cobranças foram guardados e já podem ser utilizados na operação diária.</p>
        <h2 style="margin-top: 24px; font-size: 18px; color: #111827;">Próximos passos recomendados</h2>
        <ol style="margin: 10px 0 20px; padding-left: 22px;">
          <li style="margin-bottom: 10px;"><strong>Registar clientes e contratos:</strong> associe cada cliente ao imóvel ou ligação correspondente.</li>
          <li style="margin-bottom: 10px;"><strong>Cadastrar contadores:</strong> informe o número e a instalação de cada contador.</li>
          <li style="margin-bottom: 10px;"><strong>Introduzir leituras:</strong> mantenha o consumo actualizado para gerar facturas corretas.</li>
          <li style="margin-bottom: 10px;"><strong>Emitir e reconciliar facturas:</strong> valide as cobranças estimadas e registre pagamentos recebidos.</li>
          <li style="margin-bottom: 10px;"><strong>Acompanhar relatórios:</strong> consulte atrasos, receitas e indicadores no painel administrativo.</li>
        </ol>
        <p style="margin: 24px 0;">
          <a href="${dashboardUrl}" style="display: inline-block; padding: 13px 22px; border-radius: 6px; background: #176b4d; color: #ffffff !important; text-decoration: none; font-weight: bold;">
            Abrir painel principal
          </a>
        </p>
        <p style="font-size: 14px; color: #475569;">
          Revise periodicamente as definições da empresa para manter os prazos, métodos de pagamento e regras de cobrança alinhados com a operação.
        </p>
        ${emailFooterHtml(true)}
        <p style="font-size: 12px; color: #94a3b8;">
          Site oficial: <a href="${siteUrl}" style="color: #64748b;">https://www.aquaflowmz.space</a>
        </p>
        <p style="font-size: 11px; color: #94a3b8;">
          Recebeu esta mensagem porque o consentimento para e-mails informativos está activo.
          <a href="${unsubscribeUrl}" style="color: #64748b;">Cancelar e-mails de marketing</a>.
        </p>
      </div>
    `,
    text: `Configuração concluída — ${companyName} está pronta para operar.\n\nExmo(a). ${recipientName}, os dados iniciais foram guardados. Próximos passos: registar clientes e contratos, cadastrar contadores, introduzir leituras, emitir e reconciliar facturas e acompanhar relatórios.\n\nAceda ao painel principal: ${getAppUrl("/dashboard")}.\n\nCancelar e-mails de marketing: ${getAppUrl(`/marketing/unsubscribe/${unsubscribeKey}`)}.${emailFooterText(true)}`,
  });

  if (error) {
    throw new Error(`Falha ao enviar o e-mail de conclusão do onboarding via Resend: ${error.message}`);
  }

  return data;
}

export interface CutNotificationDigestItem {
  id: string;
  clientName: string;
  meterNumber: string;
  meterSerialNumber: string;
  amountMzn?: number;
  createdAt: Date;
}

export async function sendCutNotificationDigestEmail({
  to,
  companyName,
  kind,
  items,
  reportDate,
}: {
  to: string;
  companyName: string;
  kind: "notice" | "order";
  items: CutNotificationDigestItem[];
  reportDate: string;
}) {
  if (items.length === 0) {
    throw new Error("Não é possível enviar um resumo sem registos.");
  }

  const isNotice = kind === "notice";
  const title = isNotice
    ? "Avisos de corte emitidos"
    : "Ordens de corte emitidas";
  const subject = `${title} — ${companyName} — ${reportDate}`;
  const reportUrl = getAppUrl(
    isNotice
      ? "/dashboard/reports?type=notices"
      : "/dashboard/reports?type=cutOrders",
  );
  const safeCompanyName = escapeHtml(companyName);
  const safeReportUrl = escapeHtml(reportUrl);
  const rowsHtml = items
    .map((item) => {
      const date = new Intl.DateTimeFormat("pt-MZ", {
        dateStyle: "short",
        timeZone: "Africa/Maputo",
      }).format(item.createdAt);
      return `<tr>
        <td style="padding:10px;border-bottom:1px solid #e5e7eb">${escapeHtml(item.clientName)}</td>
        <td style="padding:10px;border-bottom:1px solid #e5e7eb">${escapeHtml(item.meterNumber)}</td>
        <td style="padding:10px;border-bottom:1px solid #e5e7eb">${escapeHtml(item.meterSerialNumber)}</td>
        ${isNotice ? `<td style="padding:10px;border-bottom:1px solid #e5e7eb;text-align:right">${new Intl.NumberFormat("pt-MZ", { minimumFractionDigits: 2 }).format(item.amountMzn ?? 0)} MT</td>` : ""}
        <td style="padding:10px;border-bottom:1px solid #e5e7eb">${date}</td>
      </tr>`;
    })
    .join("");
  const headers = [
    "Cliente",
    "N.º do contador",
    "N.º de série",
    ...(isNotice ? ["Dívida"] : []),
    "Data de emissão",
  ];
  const safeHeaders = headers
    .map((header) => `<th style="padding:10px;background:#f1f5f9;text-align:left">${header}</th>`)
    .join("");
  const textItems = items
    .map((item, index) => {
      const amount = isNotice
        ? ` | Dívida: ${new Intl.NumberFormat("pt-MZ", { minimumFractionDigits: 2 }).format(item.amountMzn ?? 0)} MT`
        : "";
      return `${index + 1}. ${item.clientName} | Contador: ${item.meterNumber} | Série: ${item.meterSerialNumber}${amount} | Emitido: ${new Intl.DateTimeFormat("pt-MZ", { dateStyle: "short", timeZone: "Africa/Maputo" }).format(item.createdAt)}`;
    })
    .join("\n");
  const idempotencyKey = createHash("sha256")
    .update(`${kind}:${to}:${items.map((item) => item.id).sort().join(",")}`)
    .digest("hex");
  const from =
    process.env.RESEND_FROM_EMAIL ?? "AquaFlow <faturas@mail.aquaflowmz.space>";
  const { data, error } = await resend.emails.send(
    {
      from,
      to,
      replyTo: supportEmail,
      subject,
      html: `
        <div style="max-width:760px;margin:0 auto;padding:28px;font-family:Arial,sans-serif;line-height:1.6;color:#1f2937">
          <p style="margin:0 0 8px;color:#176b4d;font-size:13px;font-weight:bold;letter-spacing:1px">AQUAFLOW</p>
          <h1 style="margin:0 0 16px;font-size:23px;color:#123b2d">${title}</h1>
          <p>Exmos. Senhores,</p>
          <p>Segue o relatório dos <strong>${items.length}</strong> ${isNotice ? "avisos de corte emitidos" : "ordens de corte emitidas"} para <strong>${safeCompanyName}</strong> em ${escapeHtml(reportDate)}.</p>
          <div style="overflow-x:auto;margin:20px 0">
            <table style="width:100%;border-collapse:collapse;font-size:13px">
              <thead><tr>${safeHeaders}</tr></thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          </div>
          <p style="margin:24px 0"><a href="${safeReportUrl}" style="display:inline-block;padding:12px 20px;border-radius:6px;background:#176b4d;color:#fff;text-decoration:none;font-weight:bold">Consultar relatório no sistema</a></p>
          <hr style="border:0;border-top:1px solid #e5e7eb;margin:28px 0 16px">
          <p style="font-size:12px;color:#64748b">Esta mensagem automática foi enviada porque a empresa está configurada para receber estes relatórios.</p>
          <p style="font-size:12px;color:#64748b">Site: <a href="${escapeHtml(getAppUrl("/"))}" style="color:#176b4d">https://www.aquaflowmz.space</a></p>
          <p style="font-size:12px;color:#94a3b8">© ${new Date().getFullYear()} AquaFlow. Todos os direitos reservados.</p>
        </div>
      `,
      text: `${title}\n\nExmos. Senhores,\n\nSegue o relatório dos ${items.length} ${isNotice ? "avisos de corte emitidos" : "ordens de corte emitidas"} para ${companyName} em ${reportDate}.\n\n${headers.join(" | ")}\n${textItems}\n\nConsultar relatório: ${reportUrl}\n\nEsta mensagem automática foi enviada porque a empresa está configurada para receber estes relatórios.\nSite: ${getAppUrl("/")}`,
    },
    { idempotencyKey },
  );

  if (error) {
    throw new Error(`Falha ao enviar o relatório de ${isNotice ? "avisos" : "ordens"} de corte: ${error.message}`);
  }
  return data;
}

interface SendInvoiceParams {
  to: string;
  customerName: string;
  invoiceNumber: string;
  billingPeriod: string;
  amountMzn: string;
  dueDate: string;
  paymentReference: string;
  pdfBuffer?: Buffer;
}

export async function sendInvoiceEmail({
  to,
  customerName,
  invoiceNumber,
  billingPeriod,
  amountMzn,
  dueDate,
  paymentReference,
  pdfBuffer,
}: SendInvoiceParams) {
  const from =
    process.env.RESEND_FROM_EMAIL ?? "AquaFlow <faturas@mail.aquaflowmz.space>";
  const safeCustomerName = escapeHtml(customerName);
  const safeInvoiceNumber = escapeHtml(invoiceNumber);
  const safeBillingPeriod = escapeHtml(billingPeriod);
  const safeAmountMzn = escapeHtml(amountMzn);
  const safePaymentReference = escapeHtml(paymentReference);
  const safeDueDate = escapeHtml(dueDate);
  const safeSignInUrl = escapeHtml(getAppUrl());

  const { data, error } = await resend.emails.send({
    from,
    to,
    replyTo: supportEmail,
    subject: `Fatura e Ordem de Pagamento #${invoiceNumber} — ${billingPeriod}`,
    html: `
      <div style="max-width: 600px; margin: 0 auto; padding: 28px; font-family: Arial, sans-serif; line-height: 1.6; color: #1f2937;">
        <h2 style="color: #176b4d;">Factura de água — AquaFlow</h2>
        <p>Exmo(a). Sr(a). <strong>${safeCustomerName}</strong>,</p>
        <p>Apresentamos o resumo da factura referente a <strong>${safeBillingPeriod}</strong>:</p>
        <ul style="padding-left: 20px;">
          <li><strong>N.º da factura:</strong> ${safeInvoiceNumber}</li>
          <li><strong>Valor a pagar:</strong> ${safeAmountMzn} MZN</li>
          <li><strong>Referência de pagamento:</strong> ${safePaymentReference}</li>
          <li><strong>Data limite de pagamento:</strong> ${safeDueDate}</li>
        </ul>
        <p>Consulte os detalhes da sua conta na plataforma AquaFlow:</p>
        <p><a href="${safeSignInUrl}" style="display: inline-block; padding: 12px 20px; border-radius: 6px; background: #176b4d; color: #fff; text-decoration: none; font-weight: bold;">Aceder à AquaFlow</a></p>
        <p style="font-size: 13px; color: #64748b;">Em caso de dúvida, responda a esta mensagem ou contacte o nosso apoio.</p>
        ${emailFooterHtml()}
      </div>
    `,
    text: `Exmo(a). Sr(a). ${customerName}, segue o resumo da factura #${invoiceNumber} referente a ${billingPeriod}. Valor: ${amountMzn} MZN. Referência de pagamento: ${paymentReference}. Data limite: ${dueDate}. Aceda à plataforma AquaFlow: ${getAppUrl()}.${emailFooterText()}`,
    attachments: pdfBuffer
      ? [
          {
            filename: `fatura-${invoiceNumber}.pdf`,
            content: pdfBuffer,
          },
        ]
      : undefined,
  });

  if (error) {
    throw new Error(`Falha ao enviar fatura via Resend: ${error.message}`);
  }

  return data;
}

interface SendSubscriptionNoticeParams {
  to: string;
  userId?: string;
  customerName: string;
  companyName: string;
  planType: "trial" | "paid";
  stage:
    | "REMAINING_25_PERCENT"
    | "REMAINING_10_PERCENT"
    | "REMAINING_5_PERCENT"
    | "FINAL_PLAN_DAY"
    | "PENULTIMATE_DELETION_DAY"
    | "FINAL_DELETION_DAY";
  expiresAt: Date;
  deletionAt: Date;
  inactive: boolean;
  idempotencyKey: string;
  feedbackToken?: string;
}

export async function sendSubscriptionNoticeEmail({
  to,
  userId,
  customerName,
  companyName,
  planType,
  stage,
  expiresAt,
  deletionAt,
  inactive,
  idempotencyKey,
  feedbackToken,
}: SendSubscriptionNoticeParams) {
  const from =
    process.env.RESEND_SUBSCRIPTION_FROM_EMAIL ??
    process.env.RESEND_FROM_EMAIL ??
    "AquaFlow <faturas@mail.aquaflowmz.space>";
  const safeCustomerName = escapeHtml(customerName);
  const safeCompanyName = escapeHtml(companyName);
  const safeSignInUrl = escapeHtml(getAppUrl());
  const unsubscribeKey = userId
    ? await createMarketingUnsubscribeKey(userId)
    : null;
  const unsubscribeUrl = unsubscribeKey
    ? getAppUrl(`/marketing/unsubscribe/${unsubscribeKey}`)
    : null;
  const safeUnsubscribeUrl = unsubscribeUrl ? escapeHtml(unsubscribeUrl) : null;
  if (stage === "REMAINING_25_PERCENT" && !feedbackToken) {
    throw new Error("O convite para deixar opinião não foi criado.");
  }
  const feedbackUrl =
    stage === "REMAINING_25_PERCENT" && feedbackToken
      ? getAppUrl(`/feedback/${feedbackToken}`)
      : null;
  const safeFeedbackUrl = feedbackUrl ? escapeHtml(feedbackUrl) : null;
  const planLabel =
    planType === "trial" ? "período de teste gratuito" : "plano pago";
  const formatDate = (date: Date) =>
    new Intl.DateTimeFormat("pt-MZ", {
      dateStyle: "long",
      timeZone: "Africa/Maputo",
    }).format(date);
  const expiryDate = formatDate(expiresAt);
  const finalDeletionDate = formatDate(deletionAt);
  const messages = {
    REMAINING_25_PERCENT: {
      subject: "Como está a ser a sua experiência com a AquaFlow?",
      title: "Queremos saber a sua opinião",
      intro: `O seu ${planLabel} aproxima-se da data de término: ${expiryDate}.`,
    },
    REMAINING_10_PERCENT: {
      subject: "Aviso: o seu plano AquaFlow está a terminar",
      title: "O seu plano está a aproximar-se do fim",
      intro: `Falta pouco para terminar o seu ${planLabel}, previsto para ${expiryDate}.`,
    },
    REMAINING_5_PERCENT: {
      subject: "Últimos dias do seu plano AquaFlow",
      title: "O seu plano está quase a terminar",
      intro: `O seu ${planLabel} termina em breve, a ${expiryDate}.`,
    },
    FINAL_PLAN_DAY: {
      subject: "O seu plano AquaFlow está a chegar à data final",
      title: "A data final do seu plano está próxima",
      intro: `A data prevista para o término do seu ${planLabel} é ${expiryDate}.`,
    },
    PENULTIMATE_DELETION_DAY: {
      subject: "Aviso importante: a conta AquaFlow será eliminada em breve",
      title: "A eliminação da conta está próxima",
      intro: `O prazo do seu plano terminou. A conta da empresa ${safeCompanyName} será eliminada em ${finalDeletionDate} se não for renovada.`,
    },
    FINAL_DELETION_DAY: {
      subject: "Último aviso: a conta AquaFlow será eliminada",
      title: "Último aviso antes da eliminação",
      intro: `A conta da empresa ${safeCompanyName} será eliminada hoje, ${finalDeletionDate}, porque o prazo do plano terminou sem renovação.`,
    },
  }[stage];

  const feedback = inactive
    ? `Notámos que não houve acessos recentes à conta da sua empresa. A plataforma não correspondeu às suas expectativas? Conte-nos no formulário de opinião o que podemos melhorar ou que apoio podemos prestar para ajudar a sua equipa a voltar a aceder.`
    : `A sua opinião é importante para nós. Como avalia a sua experiência com a AquaFlow e o que poderíamos melhorar? Partilhe as suas sugestões através do nosso formulário.`;
  const feedbackHtml =
    stage === "REMAINING_25_PERCENT" && safeFeedbackUrl
      ? `<p>${escapeHtml(feedback)}</p><p style="margin: 24px 0;"><a href="${safeFeedbackUrl}" style="display: inline-block; padding: 12px 20px; border-radius: 6px; background: #e8f3ed; color: #176b4d; text-decoration: none; font-weight: bold;">Deixar a minha opinião</a></p>`
      : "";
  const safeIntro = messages.intro;
  const deletionWarning = `Se o plano não for renovado, a conta e os dados associados serão eliminados permanentemente em ${finalDeletionDate}. Depois da eliminação, não será possível recuperar os dados.`;
  const safeDeletionWarning = escapeHtml(deletionWarning);
  const safePlanLabel = escapeHtml(planLabel);
  const safeExpiryDate = escapeHtml(expiryDate);
  const safeTitle = escapeHtml(messages.title);

  const { data, error } = await resend.emails.send({
    from,
    to,
    replyTo: supportEmail,
    subject: messages.subject,
    html: `
      <div style="max-width: 640px; margin: 0 auto; padding: 32px 24px; font-family: Arial, sans-serif; line-height: 1.65; color: #1f2937; background: #ffffff;">
        <div style="border-top: 5px solid #176b4d; padding-top: 24px;">
          <p style="margin: 0 0 8px; color: #176b4d; font-size: 13px; font-weight: bold; letter-spacing: 1px;">AQUAFLOW</p>
          <h1 style="margin: 0 0 20px; color: #123b2d; font-size: 24px;">${safeTitle}</h1>
          <p>Exmo(a). ${safeCustomerName},</p>
          <p>${safeIntro}</p>
          ${feedbackHtml}
          <div style="margin: 24px 0; padding: 16px 18px; border: 1px solid #dce8e2; border-radius: 8px; background: #f6faf8;">
            <p style="margin: 0 0 8px;"><strong>Empresa:</strong> ${safeCompanyName}</p>
            <p style="margin: 0 0 8px;"><strong>Plano:</strong> ${safePlanLabel}</p>
            <p style="margin: 0;"><strong>Data de término:</strong> ${safeExpiryDate}</p>
          </div>
          <p>${safeDeletionWarning}</p>
          <p style="margin: 28px 0;">
            <a href="${safeSignInUrl}" style="display: inline-block; padding: 12px 20px; border-radius: 6px; background: #176b4d; color: #ffffff; text-decoration: none; font-weight: bold;">Aceder à AquaFlow</a>
          </p>
          ${emailFooterHtml()}
          <p style="font-size: 12px; color: #94a3b8;">Recebeu esta mensagem porque este endereço está registado na plataforma AquaFlow e associado à conta da sua empresa.</p>
          ${safeUnsubscribeUrl ? `<p style="font-size: 11px; color: #94a3b8;">Recebeu esta mensagem porque o consentimento para e-mails informativos está activo. <a href="${safeUnsubscribeUrl}" style="color: #64748b;">Cancelar e-mails de marketing</a>.</p>` : ""}
        </div>
      </div>
    `,
    text: [
      `Exmo(a). ${customerName},`,
      messages.intro.replaceAll(safeCompanyName, companyName),
      ...(stage === "REMAINING_25_PERCENT" ? [feedback] : []),
      ...(feedbackUrl ? [`Deixar a sua opinião: ${feedbackUrl}`] : []),
      `Empresa: ${companyName}`,
      `Plano: ${planLabel}`,
      `Data de término: ${expiryDate}`,
      deletionWarning,
      `Aceder à AquaFlow: ${getAppUrl()}`,
      `Recebeu esta mensagem porque este endereço está registado na plataforma AquaFlow e associado à conta da sua empresa.`,
      ...(unsubscribeUrl
        ? [`Cancelar e-mails de marketing: ${unsubscribeUrl}`]
        : []),
      emailFooterText(),
    ].join("\n\n"),
  }, { idempotencyKey });

  if (error) {
    throw new Error(
      `Falha ao enviar aviso de fim de plano: ${error.message}`,
    );
  }

  return data;
}

interface SendSubscriptionFeedbackParams {
  companyName: string;
  recipientName: string;
  recipientEmail: string;
  planType: "TRIAL" | "PAID";
  planExpiresAt: Date;
  rating: number;
  response: string;
  idempotencyKey: string;
}

export async function sendSubscriptionFeedbackEmail({
  companyName,
  recipientName,
  recipientEmail,
  planType,
  planExpiresAt,
  rating,
  response,
  idempotencyKey,
}: SendSubscriptionFeedbackParams) {
  const from =
    process.env.RESEND_SUBSCRIPTION_FROM_EMAIL ??
    process.env.RESEND_FROM_EMAIL ??
    "AquaFlow <faturas@mail.aquaflowmz.space>";
  const safeCompanyName = escapeHtml(companyName);
  const safeRecipientName = escapeHtml(recipientName);
  const safeRecipientEmail = escapeHtml(recipientEmail);
  const safeResponse = escapeHtml(response);
  const planLabel =
    planType === "TRIAL" ? "Período de teste gratuito" : "Plano pago";
  const expiryDate = new Intl.DateTimeFormat("pt-MZ", {
    dateStyle: "long",
    timeZone: "Africa/Maputo",
  }).format(planExpiresAt);

  const { data, error } = await resend.emails.send({
    from,
    to: "mozsoftware@gmail.com",
    replyTo: supportEmail,
    subject: "Nova opinião de cliente AquaFlow",
    html: `
      <div style="max-width: 640px; margin: 0 auto; padding: 32px 24px; font-family: Arial, sans-serif; line-height: 1.65; color: #1f2937; background: #ffffff;">
        <div style="border-top: 5px solid #176b4d; padding-top: 24px;">
          <p style="margin: 0 0 8px; color: #176b4d; font-size: 13px; font-weight: bold; letter-spacing: 1px;">AQUAFLOW</p>
          <h1 style="margin: 0 0 20px; color: #123b2d; font-size: 24px;">Nova opinião recebida</h1>
          <p>Foi submetida uma opinião através do formulário da plataforma.</p>
          <div style="margin: 24px 0; padding: 16px 18px; border: 1px solid #dce8e2; border-radius: 8px; background: #f6faf8;">
            <p><strong>Empresa:</strong> ${safeCompanyName}</p>
            <p><strong>Contacto:</strong> ${safeRecipientName} (${safeRecipientEmail})</p>
            <p><strong>Plano:</strong> ${escapeHtml(planLabel)}</p>
            <p><strong>Data de término:</strong> ${escapeHtml(expiryDate)}</p>
            <p><strong>Avaliação:</strong> ${rating}/5</p>
          </div>
          <h2 style="font-size: 18px; color: #123b2d;">Comentário</h2>
          <p style="white-space: pre-wrap;">${safeResponse}</p>
        </div>
      </div>
    `,
    text: [
      "Nova opinião recebida através da plataforma AquaFlow.",
      `Empresa: ${companyName}`,
      `Contacto: ${recipientName} (${recipientEmail})`,
      `Plano: ${planLabel}`,
      `Data de término: ${expiryDate}`,
      `Avaliação: ${rating}/5`,
      `Comentário:\n${response}`,
    ].join("\n\n"),
  }, { idempotencyKey });

  if (error) {
    throw new Error(`Falha ao encaminhar a opinião da AquaFlow: ${error.message}`);
  }

  return data;
}