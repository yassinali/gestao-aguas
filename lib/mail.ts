import { resend } from "./resend";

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

function emailFooterHtml() {
  const signInUrl = escapeHtml(getAppUrl());
  const safeSupportEmail = escapeHtml(supportEmail);

  return `
    <hr style="border: 0; border-top: 1px solid #e5e7eb; margin: 28px 0 16px;" />
    <p style="font-size: 13px; color: #64748b;">
      Esta mensagem foi enviada automaticamente pela AquaFlow.
      Para aceder à plataforma, <a href="${signInUrl}" style="color: #176b4d;">inicie sessão aqui</a>.
    </p>
    <p style="font-size: 13px; color: #64748b;">
      Precisa de ajuda? Contacte-nos através de
      <a href="mailto:${safeSupportEmail}" style="color: #176b4d;">${safeSupportEmail}</a>.
    </p>
    <p style="font-size: 12px; color: #94a3b8;">
      © ${new Date().getFullYear()} AquaFlow. Todos os direitos reservados.
    </p>
  `;
}

function emailFooterText() {
  return [
    "",
    "AquaFlow — Gestão de Água",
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