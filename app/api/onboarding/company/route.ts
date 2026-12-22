import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { generateReferralCode } from "@/lib/referral-code";
import {
  subscriptionWriteGuard,
} from "@/lib/subscription";
import { claimSignupPlanPrice, getTrialDurationDays } from "@/lib/plan-pricing";
import { isValidEmail, normalizeEmail } from "@/lib/email";
import {
  DUPLICATE_COMPANY_EMAIL_ERROR,
  isDuplicateCompanyEmailError,
} from "@/lib/company-email";
import {
  MOZAMBIQUE_PHONE_ERROR,
  MOZAMBIQUE_TAX_ID_ERROR,
  isValidMozambiquePhone,
  isValidMozambiqueTaxId,
} from "@/lib/mozambique-contact";
import { normalizeBankAccounts, normalizePaymentNumbers } from "@/lib/company-payment-details";
import { sendOnboardingCompletedEmail } from "@/lib/mail";

type OnboardingStep = "general" | "pricing" | "billing" | "payments";

type StepUpdateData =
  | {
      name: string;
      taxId: string;
      email: string;
      phone: string;
      address: string;
      city: string;
      province: string;
      logo: string | null;
    }
  | {
      minimumCharge: Prisma.Decimal;
      minimumCubicMeters: number;
      pricePerCubicMeter: Prisma.Decimal;
    }
  | {
      enableEstimatedInvoices: boolean;
      billingDay: number;
      billingDueDay: number | null;
      billingDueNextMonth: boolean;
      estimatedInvoiceSampleSize: number;
      lateFeePercentage: Prisma.Decimal;
      cutNoticeMinOverdueDays: number;
      cutNoticeMinimumDebt: Prisma.Decimal | null;
      cutOrderDelayDays: number;
    }
  | {
      acceptCash: boolean;
      acceptCard: boolean;
      acceptBankTransfer: boolean;
      acceptEmola: boolean;
      acceptMpesa: boolean;
      bankName: string | null;
      bankAccount: string | null;
      bankCode: string | null;
      bankAccounts: { bankName: string; bankAccount: string; bankCode: string }[];
      emolaNumbers: string[];
      mpesaNumbers: string[];
      emolaNumber: string | null;
      mpesaNumber: string | null;
    };

const stepIndexes: Record<OnboardingStep, number> = {
  general: 0,
  pricing: 1,
  billing: 2,
  payments: 3,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getString(data: Record<string, unknown>, key: string) {
  return typeof data[key] === "string" ? data[key].trim() : "";
}

function getNumber(data: Record<string, unknown>, key: string) {
  const value = data[key];
  if (
    (typeof value !== "string" && typeof value !== "number") ||
    (typeof value === "string" && value.trim() === "")
  ) {
    return null;
  }

  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function hashValue(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

async function verifyCompanyEmailTicket(
  userId: string,
  email: string,
  ticket: unknown,
) {
  if (typeof ticket !== "string" || ticket.trim() === "") return false;

  const verification = await prisma.verification.findFirst({
    where: {
      identifier: `company-email-verified:${userId}`,
      expiresAt: { gt: new Date() },
    },
  });
  if (!verification) return false;

  const [ticketHash, verifiedEmail] = verification.value.split(":");
  return (
    verifiedEmail?.toLowerCase() === email.toLowerCase() &&
    ticketHash === hashValue(ticket)
  );
}

function validateStep(
  step: OnboardingStep,
  data: Record<string, unknown>,
):
  | { success: true; data: StepUpdateData }
  | { success: false; error: string } {
  if (step === "general") {
    const values = {
      name: getString(data, "name"),
      taxId: getString(data, "taxId"),
      email: normalizeEmail(data.email),
      phone: getString(data, "phone"),
      address: getString(data, "address"),
      city: getString(data, "city"),
      province: getString(data, "province"),
      logo: typeof data.logo === "string" && data.logo ? data.logo : null,
    };

    if (
      !values.name ||
      !values.taxId ||
      !values.email ||
      !values.phone ||
      !values.address ||
      !values.city ||
      !values.province
    ) {
      return { success: false, error: "Preencha todos os dados gerais da empresa." };
    }
    if (!isValidEmail(values.email)) {
      return {
        success: false,
        error: "Introduza um endereço de e-mail válido para a empresa.",
      };
    }
    if (!isValidMozambiqueTaxId(values.taxId)) {
      return { success: false, error: MOZAMBIQUE_TAX_ID_ERROR };
    }
    if (!isValidMozambiquePhone(values.phone)) {
      return { success: false, error: MOZAMBIQUE_PHONE_ERROR };
    }
    if (
      typeof data.companyEmailVerificationToken !== "string" ||
      data.companyEmailVerificationToken.trim() === ""
    ) {
      return {
        success: false,
        error: "Confirme o e-mail da empresa com o código OTP antes de continuar.",
      };
    }
    if (values.logo !== null) {
      const match = /^data:image\/(?:png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/i.exec(values.logo);
      if (!match) {
        return { success: false, error: "Carregue um logótipo PNG, JPG ou WebP válido." };
      }
      const decoded = Buffer.from(match[1], "base64");
      if (decoded.length === 0 || decoded.length > 1024 * 1024) {
        return { success: false, error: "O logótipo deve ter no máximo 1 MB." };
      }
    }

    return { success: true, data: values };
  }

  if (step === "pricing") {
    const minimumCharge = getNumber(data, "minimumCharge");
    const minimumCubicMeters = getNumber(data, "minimumCubicMeters");
    const pricePerCubicMeter = getNumber(data, "pricePerCubicMeter");
    if (
      minimumCharge === null ||
      minimumCubicMeters === null ||
      pricePerCubicMeter === null ||
      minimumCharge < 0 ||
      !Number.isInteger(minimumCubicMeters) ||
      minimumCubicMeters < 0 ||
      pricePerCubicMeter < 0
    ) {
      return {
        success: false,
        error: "Preencha os preços com valores válidos iguais ou superiores a zero.",
      };
    }

    return {
      success: true,
      data: {
        minimumCharge: new Prisma.Decimal(minimumCharge),
        minimumCubicMeters,
        pricePerCubicMeter: new Prisma.Decimal(pricePerCubicMeter),
      },
    };
  }

  if (step === "billing") {
    const billingDay = getNumber(data, "billingDay");
    const billingDueDay =
      data.billingDueDay === null || data.billingDueDay === "" || data.billingDueDay === undefined
        ? null
        : getNumber(data, "billingDueDay");
    const billingDueNextMonth = data.billingDueNextMonth;
    const estimatedInvoiceSampleSize = getNumber(
      data,
      "estimatedInvoiceSampleSize",
    );
    const lateFeePercentage = getNumber(data, "lateFeePercentage");
    const cutNoticeMinOverdueDays = getNumber(data, "cutNoticeMinOverdueDays");
    const cutNoticeMinimumDebt =
      data.cutNoticeMinimumDebt === null ||
      data.cutNoticeMinimumDebt === "" ||
      data.cutNoticeMinimumDebt === undefined
        ? null
        : getNumber(data, "cutNoticeMinimumDebt");
    const cutOrderDelayDays = getNumber(data, "cutOrderDelayDays");
    const enableEstimatedInvoices = data.enableEstimatedInvoices;

    if (
      typeof enableEstimatedInvoices !== "boolean" ||
      billingDay === null ||
      !Number.isInteger(billingDay) ||
      billingDay < 1 ||
      billingDay > 28 ||
      (billingDueDay !== null &&
        (!Number.isInteger(billingDueDay) ||
          billingDueDay < 1 ||
          billingDueDay > 28 ||
          billingDueDay === billingDay)) ||
      typeof billingDueNextMonth !== "boolean" ||
      estimatedInvoiceSampleSize === null ||
      ![3, 4].includes(estimatedInvoiceSampleSize) ||
      lateFeePercentage === null ||
      lateFeePercentage < 0 ||
      lateFeePercentage > 100 ||
      cutNoticeMinOverdueDays === null ||
      !Number.isInteger(cutNoticeMinOverdueDays) ||
      cutNoticeMinOverdueDays < 1 ||
      cutNoticeMinOverdueDays > 365 ||
      (cutNoticeMinimumDebt !== null &&
        (cutNoticeMinimumDebt < 0 || !Number.isFinite(cutNoticeMinimumDebt))) ||
      cutOrderDelayDays === null ||
      !Number.isInteger(cutOrderDelayDays) ||
      cutOrderDelayDays < 1 ||
      cutOrderDelayDays > 365
    ) {
      return {
        success: false,
        error: "Preencha todos os dados de facturação com valores válidos.",
      };
    }

    return {
      success: true,
      data: {
        enableEstimatedInvoices,
        billingDay,
        billingDueDay,
        billingDueNextMonth:
          billingDueDay !== null &&
          billingDueDay > billingDay &&
          billingDueNextMonth === true,
        estimatedInvoiceSampleSize,
        lateFeePercentage: new Prisma.Decimal(lateFeePercentage),
        cutNoticeMinOverdueDays,
        cutNoticeMinimumDebt:
          cutNoticeMinimumDebt === null
            ? null
            : new Prisma.Decimal(cutNoticeMinimumDebt),
        cutOrderDelayDays,
      },
    };
  }

  if (
    typeof data.acceptCash !== "boolean" ||
    typeof data.acceptCard !== "boolean" ||
    typeof data.acceptBankTransfer !== "boolean" ||
    typeof data.acceptEmola !== "boolean" ||
    typeof data.acceptMpesa !== "boolean"
  ) {
    return {
      success: false,
      error: "Seleccione pelo menos um método de pagamento.",
    };
  }

  const values = {
    acceptCash: data.acceptCash,
    acceptCard: data.acceptCard,
    acceptBankTransfer: data.acceptBankTransfer,
    acceptEmola: data.acceptEmola,
    acceptMpesa: data.acceptMpesa,
  };
  if (!Object.values(values).some(Boolean)) {
    return {
      success: false,
      error: "Seleccione pelo menos um método de pagamento.",
    };
  }

  const bankAccounts = values.acceptBankTransfer
    ? normalizeBankAccounts(data.bankAccounts)
    : [];
  if (
    values.acceptBankTransfer &&
    (bankAccounts.length === 0 ||
      bankAccounts.some((account) => !account.bankName || !account.bankAccount))
  ) {
    return {
      success: false,
      error: "Indique o nome do banco e o número da conta para aceitar transferências.",
    };
  }
  const emolaNumbers = values.acceptEmola
    ? normalizePaymentNumbers(data.emolaNumbers)
    : [];
  if (values.acceptEmola && emolaNumbers.length === 0) {
    return {
      success: false,
      error: "Indique o número de telefone para pagamentos por E-Mola.",
    };
  }
  const mpesaNumbers = values.acceptMpesa
    ? normalizePaymentNumbers(data.mpesaNumbers)
    : [];
  if (values.acceptMpesa && mpesaNumbers.length === 0) {
    return {
      success: false,
      error: "Indique o número de telefone para pagamentos por M-Pesa.",
    };
  }

  return {
    success: true,
    data: {
      ...values,
      bankName: bankAccounts[0]?.bankName || null,
      bankAccount: bankAccounts[0]?.bankAccount || null,
      bankCode: bankAccounts[0]?.bankCode || null,
      bankAccounts,
      emolaNumbers,
      mpesaNumbers,
      emolaNumber: emolaNumbers[0] || null,
      mpesaNumber: mpesaNumbers[0] || null,
    },
  };
}

export async function GET(request: Request) {
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session) {
      return NextResponse.json({ error: "Inicie sessão para continuar." }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { companyId: true, role: true },
    });
    if (!user) {
      return NextResponse.json({ error: "Utilizador não encontrado." }, { status: 404 });
    }
    if (!user.companyId) {
      return NextResponse.json({
        company: null,
        settingsOnboardingCompleted: false,
        settingsOnboardingStep: 0,
      });
    }
    if (user.role !== "ADMIN") {
      return NextResponse.json({ error: "Apenas um administrador pode concluir esta configuração." }, { status: 403 });
    }

    const company = await prisma.company.findUnique({
      where: { id: user.companyId },
      select: {
        name: true,
        taxId: true,
        email: true,
        phone: true,
        address: true,
        city: true,
        province: true,
        logo: true,
        minimumCharge: true,
        minimumCubicMeters: true,
        pricePerCubicMeter: true,
        enableEstimatedInvoices: true,
        billingDay: true,
        billingDueDay: true,
        billingDueNextMonth: true,
        estimatedInvoiceSampleSize: true,
        lateFeePercentage: true,
        cutNoticeMinOverdueDays: true,
        cutNoticeMinimumDebt: true,
        cutOrderDelayDays: true,
        acceptCash: true,
        acceptCard: true,
        acceptBankTransfer: true,
        acceptEmola: true,
        acceptMpesa: true,
        bankName: true,
        bankAccount: true,
        bankCode: true,
        emolaNumber: true,
        mpesaNumber: true,
        bankAccounts: true,
        emolaNumbers: true,
        mpesaNumbers: true,
        settingsOnboardingCompleted: true,
        settingsOnboardingStep: true,
      },
    });
    if (!company) {
      return NextResponse.json({ error: "Empresa não encontrada." }, { status: 404 });
    }

    return NextResponse.json({
      company: {
        ...company,
        minimumCharge: company.minimumCharge.toString(),
        pricePerCubicMeter: company.pricePerCubicMeter.toString(),
        lateFeePercentage: company.lateFeePercentage.toString(),
      },
      settingsOnboardingCompleted: company.settingsOnboardingCompleted,
      settingsOnboardingStep: company.settingsOnboardingStep,
    });
  } catch (error) {
    console.error("Erro ao consultar o progresso da configuração:", error);
    return NextResponse.json(
      { error: "Não foi possível carregar o progresso da configuração." },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.json({ error: "Inicie sessão para continuar." }, { status: 401 });
  }

  try {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Os dados gerais não são válidos." }, { status: 400 });
    }
    if (!isRecord(body)) {
      return NextResponse.json({ error: "Os dados gerais não são válidos." }, { status: 400 });
    }

    const generalData = {
      name: getString(body, "name"),
      taxId: getString(body, "taxId"),
      email: normalizeEmail(body.email),
      phone: getString(body, "phone"),
      address: getString(body, "address"),
      city: getString(body, "city"),
      province: getString(body, "province"),
      logo: typeof body.logo === "string" && body.logo ? body.logo : null,
      companyEmailVerificationToken:
        typeof body.companyEmailVerificationToken === "string"
          ? body.companyEmailVerificationToken
          : "",
    };
    const validation = validateStep("general", generalData);
    if (!validation.success) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }
    const companyEmailVerified = await verifyCompanyEmailTicket(
      session.user.id,
      generalData.email,
      generalData.companyEmailVerificationToken,
    );
    if (!companyEmailVerified) {
      return NextResponse.json(
        {
          error: "Confirme o e-mail da empresa com o código OTP antes de continuar.",
        },
        { status: 400 },
      );
    }
    const { companyEmailVerificationToken: _verificationToken, ...companyData } =
      generalData;
    const duplicateCompany = await prisma.company.findFirst({
      where: { email: { equals: generalData.email, mode: "insensitive" } },
      select: { id: true },
    });
    if (duplicateCompany) {
      return NextResponse.json(
        { error: DUPLICATE_COMPANY_EMAIL_ERROR, code: "COMPANY_EMAIL_ALREADY_EXISTS" },
        { status: 409 },
      );
    }

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { companyId: true, createdAt: true },
    });
    if (!user) {
      return NextResponse.json({ error: "Utilizador não encontrado." }, { status: 404 });
    }
    if (user.companyId) {
      return NextResponse.json(
        { error: "A sua conta já está associada a uma empresa." },
        { status: 409 },
      );
    }

    const referralCode = typeof body.referralCode === "string"
      ? body.referralCode.trim().toUpperCase()
      : "";
    const referringCompany = referralCode
      ? await prisma.company.findUnique({
          where: { referralCode },
          select: { id: true },
        })
      : null;

    if (referralCode && !referringCompany) {
      return NextResponse.json({ error: "O código de referência não é válido." }, { status: 400 });
    }

    const trialDurationDays = await getTrialDurationDays();
    const trialEndsAt = new Date(user.createdAt);
    trialEndsAt.setDate(trialEndsAt.getDate() + trialDurationDays);

    const company = await prisma.$transaction(async (transaction) => {
      const planPriceMzn = await claimSignupPlanPrice(transaction, new Date());
      const newCompany = await transaction.company.create({
        data: {
          ...companyData,
          trialEndsAt,
          planPriceMzn,
          referralCode: generateReferralCode(),
          ...(referringCompany
            ? { referredByCompanyId: referringCompany.id }
            : {}),
          settingsOnboardingCompleted: false,
          settingsOnboardingStep: 1,
        },
        select: { id: true },
      });

      const assigned = await transaction.user.updateMany({
        where: { id: session.user.id, companyId: null },
        data: { companyId: newCompany.id, role: "ADMIN" },
      });

      if (assigned.count !== 1) {
        throw new Error("ONBOARDING_ALREADY_COMPLETED");
      }

      return newCompany;
    });

    return NextResponse.json(
      { companyId: company.id, settingsOnboardingStep: 1 },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof Error && error.message === "ONBOARDING_ALREADY_COMPLETED") {
      return NextResponse.json(
        { error: "A sua conta já está associada a uma empresa." },
        { status: 409 },
      );
    }

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const target = error.meta?.target;
      if (Array.isArray(target) && target.includes("taxId")) {
        return NextResponse.json(
          { error: "Este NUIT já está associado a uma empresa." },
          { status: 409 },
        );
      }
      if (isDuplicateCompanyEmailError(error)) {
        return NextResponse.json(
          { error: DUPLICATE_COMPANY_EMAIL_ERROR, code: "COMPANY_EMAIL_ALREADY_EXISTS" },
          { status: 409 },
        );
      }
      return NextResponse.json(
        { error: "Não foi possível gerar um código de referência único. Tente novamente." },
        { status: 409 },
      );
    }

    console.error("Erro ao iniciar a configuração da empresa:", error);
    return NextResponse.json(
      { error: "Não foi possível guardar os dados gerais da empresa." },
      { status: 500 },
    );
  }
}

export async function PUT(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.json({ error: "Inicie sessão para continuar." }, { status: 401 });
  }

  try {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Os dados da configuração não são válidos." }, { status: 400 });
    }
    if (
      !isRecord(body) ||
      typeof body.step !== "string" ||
      !Object.prototype.hasOwnProperty.call(stepIndexes, body.step) ||
      !isRecord(body.data)
    ) {
      return NextResponse.json({ error: "Indique uma secção válida para guardar." }, { status: 400 });
    }

    const step = body.step as OnboardingStep;
    const stepData = body.data;
    const stepIndex = stepIndexes[step];
    const validation = validateStep(step, stepData);
    if (!validation.success) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }
    if (step === "general") {
      const companyEmailVerified = await verifyCompanyEmailTicket(
        session.user.id,
        getString(stepData, "email"),
        stepData.companyEmailVerificationToken,
      );
      if (!companyEmailVerified) {
        return NextResponse.json(
          {
            error: "Confirme o e-mail da empresa com o código OTP antes de continuar.",
          },
          { status: 400 },
        );
      }
    }

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { companyId: true, role: true },
    });
    if (!user?.companyId) {
      return NextResponse.json(
        { error: "Guarde primeiro os dados gerais da empresa." },
        { status: 409 },
      );
    }
    if (user.role !== "ADMIN") {
      return NextResponse.json({ error: "Apenas um administrador pode concluir esta configuração." }, { status: 403 });
    }
    const companyId = user.companyId;
    const subscriptionError = await subscriptionWriteGuard(companyId, true);
    if (subscriptionError) return subscriptionError;

    const result = await prisma.$transaction(async (transaction) => {
      const company = await transaction.company.findUnique({
        where: { id: companyId },
        select: {
          settingsOnboardingCompleted: true,
          settingsOnboardingStep: true,
        },
      });
      if (!company) {
        return { error: "Empresa não encontrada.", status: 404 };
      }
      if (company.settingsOnboardingCompleted) {
        return {
          error: "A configuração inicial da empresa já foi concluída.",
          status: 409,
        };
      }
      if (stepIndex > company.settingsOnboardingStep) {
        return {
          error: "Conclua primeiro as secções anteriores.",
          status: 409,
        };
      }

      if (step === "general") {
        const email = normalizeEmail(stepData.email);
        const duplicateCompany = await transaction.company.findFirst({
          where: {
            id: { not: companyId },
            email: { equals: email, mode: "insensitive" },
          },
          select: { id: true },
        });
        if (duplicateCompany) {
          return {
            error: DUPLICATE_COMPANY_EMAIL_ERROR,
            status: 409,
          };
        }
      }

      const savedStep = Math.max(company.settingsOnboardingStep, stepIndex + 1);
      const settingsOnboardingCompleted = savedStep === 4;
      const updatedCompany = await transaction.company.update({
        where: { id: companyId },
        data: {
          ...validation.data,
          ...(step === "billing"
            ? { cutNoticeSettingsCompletedAt: new Date() }
            : {}),
          settingsOnboardingStep: savedStep,
          settingsOnboardingCompleted,
        },
        select: {
          settingsOnboardingStep: true,
          settingsOnboardingCompleted: true,
        },
      });

      return { ...updatedCompany };
    });

    if ("error" in result) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status },
      );
    }

    if (result.settingsOnboardingCompleted) {
      try {
        const completion = await prisma.company.findUnique({
          where: { id: companyId },
          select: {
            name: true,
            onboardingEmailSentAt: true,
          },
        });
        const recipient = await prisma.user.findUnique({
          where: { id: session.user.id },
          select: {
            id: true,
            name: true,
            email: true,
          },
        });

        if (
          completion &&
          recipient &&
          completion.onboardingEmailSentAt === null
        ) {
          const claimed = await prisma.company.updateMany({
            where: {
              id: companyId,
              onboardingEmailSentAt: null,
            },
            data: {
              onboardingEmailSentAt: new Date(),
            },
          });

          if (claimed.count === 1) {
            try {
              await sendOnboardingCompletedEmail({
                to: recipient.email,
                recipientName: recipient.name,
                companyName: completion.name,
                userId: recipient.id,
              });
            } catch (emailError) {
              await prisma.company.updateMany({
                where: {
                  id: companyId,
                  onboardingEmailSentAt: { not: null },
                },
                data: {
                  onboardingEmailSentAt: null,
                },
              }).catch(() => undefined);
              throw emailError;
            }
          }
        }
      } catch (emailError) {
        console.error("Falha ao enviar o e-mail de conclusão do onboarding:", emailError);
      }
    }

    return NextResponse.json(result);
  } catch (error) {
    if (isDuplicateCompanyEmailError(error)) {
      return NextResponse.json(
        { error: DUPLICATE_COMPANY_EMAIL_ERROR, code: "COMPANY_EMAIL_ALREADY_EXISTS" },
        { status: 409 },
      );
    }
    console.error("Erro ao guardar uma secção do onboarding:", error);
    return NextResponse.json(
      { error: "Não foi possível guardar esta secção. Tente novamente." },
      { status: 500 },
    );
  }
}
