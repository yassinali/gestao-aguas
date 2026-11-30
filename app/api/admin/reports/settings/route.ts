import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { subscriptionWriteGuard } from "@/lib/subscription";
import { getRequestCompanyId, hasCompanyRoleAccess } from "@/lib/super-admin-company";
import { isSuperAdminEmail } from "@/lib/super-admin";
import { Decimal } from "@prisma/client/runtime/library";
import { NextResponse } from "next/server";

function serializeSettings(company: {
  cutNoticeMinOverdueDays: number | null;
  cutNoticeMinimumDebt: Decimal | null;
  cutNoticeSettingsCompletedAt: Date | null;
}) {
  return {
    minimumOverdueDays: company.cutNoticeMinOverdueDays ?? null,
    minimumDebt:
      company.cutNoticeMinimumDebt !== null && company.cutNoticeMinimumDebt !== undefined
        ? Number(company.cutNoticeMinimumDebt)
        : null,
    configuredAt: company.cutNoticeSettingsCompletedAt,
  };
}

export async function GET(request: Request) {
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session || !hasCompanyRoleAccess(session.user, ["ADMIN", "CASHIER"])) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const companyId = getRequestCompanyId(request, session.user);
    if (!companyId) {
      return NextResponse.json({ error: "Seleccione uma empresa." }, { status: 400 });
    }

    const company = await prisma.company.findUnique({
      where: { id: companyId },
      select: {
        cutNoticeMinOverdueDays: true,
        cutNoticeMinimumDebt: true,
        cutNoticeSettingsCompletedAt: true,
      },
    });

    if (!company) {
      return NextResponse.json({ error: "Empresa não encontrada." }, { status: 404 });
    }

    return NextResponse.json({ settings: serializeSettings(company) });
  } catch (error) {
    console.error("Erro ao consultar configuração dos avisos:", error);
    return NextResponse.json(
      { error: "Não foi possível carregar a configuração." },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request) {
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session || !hasCompanyRoleAccess(session.user, ["ADMIN"])) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const companyId = getRequestCompanyId(request, session.user);
    if (!companyId) {
      return NextResponse.json({ error: "Seleccione uma empresa." }, { status: 400 });
    }

    const subscriptionError = await subscriptionWriteGuard(
      companyId,
      isSuperAdminEmail(session.user.email)
    );
    if (subscriptionError) return subscriptionError;

    let body: Record<string, unknown>;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Corpo da requisição inválido." }, { status: 400 });
    }

    const minimumOverdueDays = Number(body.minimumOverdueDays);
    const rawMinimumDebt = body.minimumDebt;
    const minimumDebt =
      rawMinimumDebt === null || rawMinimumDebt === undefined || rawMinimumDebt === ""
        ? null
        : Number(rawMinimumDebt);

    if (
      !Number.isInteger(minimumOverdueDays) ||
      minimumOverdueDays < 1 ||
      minimumOverdueDays > 365 ||
      (minimumDebt !== null && (!Number.isFinite(minimumDebt) || minimumDebt < 0))
    ) {
      return NextResponse.json(
        { error: "Os limites dos avisos são inválidos." },
        { status: 400 }
      );
    }

    const company = await prisma.company.update({
      where: { id: companyId },
      data: {
        cutNoticeMinOverdueDays: minimumOverdueDays,
        cutNoticeMinimumDebt: minimumDebt === null ? null : new Decimal(minimumDebt),
        cutNoticeSettingsCompletedAt: new Date(),
      },
      select: {
        cutNoticeMinOverdueDays: true,
        cutNoticeMinimumDebt: true,
        cutNoticeSettingsCompletedAt: true,
      },
    });

    return NextResponse.json({ settings: serializeSettings(company) });
  } catch (error) {
    console.error("Erro ao guardar configuração dos avisos:", error);
    return NextResponse.json(
      { error: "Não foi possível guardar a configuração." },
      { status: 500 }
    );
  }
}