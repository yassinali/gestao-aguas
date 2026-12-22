import { auth } from "@/lib/auth";
import { inngest } from "@/inngest/client";
import { prisma } from "@/lib/prisma";
import { isSuperAdminEmail } from "@/lib/super-admin";
import { NextResponse } from "next/server";

const SETTINGS_ID = "global";
const MINUTE_START = 0;
const MINUTE_END = 23 * 60 + 59;

async function requireSuperAdmin(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  return session && isSuperAdminEmail(session.user.email);
}

function isMinute(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= MINUTE_START &&
    value <= MINUTE_END
  );
}

function isCompanyIds(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length <= 5000 &&
    value.every((id) => typeof id === "string" && id.length > 0) &&
    new Set(value).size === value.length
  );
}

export async function GET(request: Request) {
  if (!(await requireSuperAdmin(request))) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 403 });
  }

  const [settings, companies] = await Promise.all([
    prisma.platformPlanSettings.findUnique({ where: { id: SETTINGS_ID } }),
    prisma.company.findMany({
      orderBy: [{ name: "asc" }, { id: "asc" }],
      select: {
        id: true,
        name: true,
        email: true,
        emailCutNotices: true,
        emailCutOrders: true,
      },
    }),
  ]);
  if (!settings) {
    return NextResponse.json(
      { error: "As configurações globais ainda não foram inicializadas." },
      { status: 503 },
    );
  }

  return NextResponse.json(
    {
      settings: {
        startMinute: settings.cutEmailStartMinute,
        endMinute: settings.cutEmailEndMinute,
        delaySeconds: settings.cutEmailDelaySeconds,
      },
      companies,
      timezone: "Africa/Maputo",
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function PUT(request: Request) {
  if (!(await requireSuperAdmin(request))) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  }

  if (typeof body !== "object" || body === null) {
    return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  }
  const data = body as Record<string, unknown>;
  const { startMinute, endMinute, delaySeconds, noticeCompanyIds, orderCompanyIds } = data;
  if (
    !isMinute(startMinute) ||
    !isMinute(endMinute) ||
    startMinute >= endMinute ||
    typeof delaySeconds !== "number" ||
    !Number.isInteger(delaySeconds) ||
    delaySeconds < 2 ||
    delaySeconds > 30 ||
    !isCompanyIds(noticeCompanyIds) ||
    !isCompanyIds(orderCompanyIds)
  ) {
    return NextResponse.json(
      {
        error:
          "Indique um intervalo no mesmo dia entre 00:00 e 23:59, atraso entre 2 e 30 segundos e empresas válidas.",
      },
      { status: 400 },
    );
  }

  const selectedIds = [...new Set([...noticeCompanyIds, ...orderCompanyIds])];
  if (selectedIds.length > 0) {
    const foundCount = await prisma.company.count({
      where: { id: { in: selectedIds } },
    });
    if (foundCount !== selectedIds.length) {
      return NextResponse.json(
        { error: "Uma ou mais empresas seleccionadas não existem." },
        { status: 400 },
      );
    }
  }

  await prisma.$transaction(async (transaction) => {
    await transaction.platformPlanSettings.update({
      where: { id: SETTINGS_ID },
      data: {
        cutEmailStartMinute: startMinute,
        cutEmailEndMinute: endMinute,
        cutEmailDelaySeconds: delaySeconds,
      },
    });
    await transaction.company.updateMany({
      data: { emailCutNotices: false, emailCutOrders: false },
    });
    if (noticeCompanyIds.length > 0) {
      await transaction.company.updateMany({
        where: { id: { in: noticeCompanyIds } },
        data: { emailCutNotices: true },
      });
    }
    if (orderCompanyIds.length > 0) {
      await transaction.company.updateMany({
        where: { id: { in: orderCompanyIds } },
        data: { emailCutOrders: true },
      });
    }
  });

  try {
    await inngest.send({
      name: "app/schedule.updated",
      data: {
        id: SETTINGS_ID,
        source: "admin",
        startMinute,
        endMinute,
        delaySeconds,
        timezone: "Africa/Maputo",
      },
    });
  } catch (err) {
    console.error("Falha ao notificar o Inngest sobre atualização de horário:", err);
  }

  return GET(request);
}
