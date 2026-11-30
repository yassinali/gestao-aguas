import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { generateReferralCode } from "@/lib/referral-code";
import { TRIAL_DURATION_DAYS } from "@/lib/subscription";
import { isValidEmail, normalizeEmail } from "@/lib/email";
import {
  MOZAMBIQUE_PHONE_ERROR,
  MOZAMBIQUE_TAX_ID_ERROR,
  isValidMozambiquePhone,
  isValidMozambiqueTaxId,
} from "@/lib/mozambique-contact";
import { NextResponse } from "next/server";

export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });

  if (!session) {
    return NextResponse.json({ error: "Inicie sessão para continuar." }, { status: 401 });
  }

  if (session.user.companyId) {
    return NextResponse.json({ error: "A sua conta já está associada a uma empresa." }, { status: 409 });
  }

  try {
    const body = await request.json();
    const fields = ["name", "taxId", "email", "phone", "address", "city", "province"] as const;
    const values = {
      name: typeof body?.name === "string" ? body.name.trim() : "",
      taxId: typeof body?.taxId === "string" ? body.taxId.trim() : "",
      email: normalizeEmail(body?.email),
      phone: typeof body?.phone === "string" ? body.phone.trim() : "",
      address: typeof body?.address === "string" ? body.address.trim() : "",
      city: typeof body?.city === "string" ? body.city.trim() : "",
      province: typeof body?.province === "string" ? body.province.trim() : "",
    };
    const referralCode = typeof body?.referralCode === "string"
      ? body.referralCode.trim().toUpperCase()
      : "";

    if (fields.some((field) => !values[field])) {
      return NextResponse.json({ error: "Preencha todos os dados da empresa." }, { status: 400 });
    }
    if (!isValidEmail(values.email)) {
      return NextResponse.json({ error: "Introduza um endereço de e-mail válido para a empresa." }, { status: 400 });
    }
    if (!isValidMozambiqueTaxId(values.taxId)) {
      return NextResponse.json({ error: MOZAMBIQUE_TAX_ID_ERROR }, { status: 400 });
    }
    if (!isValidMozambiquePhone(values.phone)) {
      return NextResponse.json({ error: MOZAMBIQUE_PHONE_ERROR }, { status: 400 });
    }

    const referringCompany = referralCode
      ? await prisma.company.findUnique({
          where: { referralCode },
          select: { id: true },
        })
      : null;

    if (referralCode && !referringCompany) {
      return NextResponse.json({ error: "O código de referência não é válido." }, { status: 400 });
    }

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { companyId: true, createdAt: true },
    });

    if (!user || user.companyId) {
      return NextResponse.json({ error: "A sua conta já está associada a uma empresa." }, { status: 409 });
    }

    const trialEndsAt = new Date(user.createdAt);
    trialEndsAt.setDate(trialEndsAt.getDate() + TRIAL_DURATION_DAYS);

    const company = await prisma.$transaction(async (transaction) => {
      const newCompany = await transaction.company.create({
        data: {
          ...values,
          trialEndsAt,
          referralCode: generateReferralCode(),
          referredByCompanyId: referringCompany?.id,
        },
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

    return NextResponse.json({ companyId: company.id }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "ONBOARDING_ALREADY_COMPLETED") {
      return NextResponse.json({ error: "A sua conta já está associada a uma empresa." }, { status: 409 });
    }

    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    ) {
      const target =
        "meta" in error &&
        typeof error.meta === "object" &&
        error.meta !== null &&
        "target" in error.meta
          ? error.meta.target
          : null;

      if (Array.isArray(target) && target.includes("taxId")) {
        return NextResponse.json({ error: "Este NUIT já está associado a uma empresa." }, { status: 409 });
      }

      return NextResponse.json({ error: "Não foi possível gerar um código de referência único. Tente novamente." }, { status: 409 });
    }

    console.error("Erro ao concluir o onboarding da empresa:", error);
    return NextResponse.json({ error: "Não foi possível registar a empresa." }, { status: 500 });
  }
}
