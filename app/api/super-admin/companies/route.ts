import { auth } from "@/lib/auth";
import { isSuperAdminEmail } from "@/lib/super-admin";
import { getSubscriptionExpiry, PLAN_DURATION_DAYS } from "@/lib/subscription";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

async function requireSuperAdmin(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  return session && isSuperAdminEmail(session.user.email);
}

export async function GET(request: Request) {
  if (!(await requireSuperAdmin(request))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  const companies = await prisma.company.findMany({
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      createdAt: true,
      trialEndsAt: true,
      paidUntil: true,
    },
  });
  const now = Date.now();

  return NextResponse.json(
    {
      planDurationDays: PLAN_DURATION_DAYS,
      companies: companies.map((company) => {
        const planExpiresAt = getSubscriptionExpiry(company.trialEndsAt, company.paidUntil);
        return {
          ...company,
          active: !planExpiresAt || planExpiresAt.getTime() > now,
          planExpiresAt,
        };
      }),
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
    !("companyId" in body) ||
    typeof body.companyId !== "string" ||
    !body.companyId
  ) {
    return NextResponse.json({ error: "Seleccione uma empresa válida." }, { status: 400 });
  }

  const company = await prisma.company.findUnique({
    where: { id: body.companyId },
    select: { id: true, trialEndsAt: true, paidUntil: true },
  });
  if (!company) return NextResponse.json({ error: "Empresa não encontrada." }, { status: 404 });

  const currentExpiry = getSubscriptionExpiry(company.trialEndsAt, company.paidUntil);
  const startAt = Math.max(Date.now(), currentExpiry?.getTime() ?? 0);
  const paidUntil = new Date(startAt + PLAN_DURATION_DAYS * 24 * 60 * 60 * 1000);
  const updatedCompany = await prisma.company.update({
    where: { id: company.id },
    data: { paidUntil },
    select: { id: true, paidUntil: true },
  });

  return NextResponse.json({ company: updatedCompany });
}
