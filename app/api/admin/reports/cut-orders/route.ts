import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { getRequestCompanyId, hasCompanyRoleAccess } from "@/lib/super-admin-company";
import { prisma } from "@/lib/prisma";
import { isSuperAdminEmail } from "@/lib/super-admin";
import { subscriptionWriteGuard } from "@/lib/subscription";

export async function GET(request: Request) {
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session || !hasCompanyRoleAccess(session.user, ["ADMIN", "CASHIER"])) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const companyId = getRequestCompanyId(request, session.user);
    if (!companyId) {
      return NextResponse.json(
        { error: "Seleccione uma empresa." },
        { status: 400 },
      );
    }

    const orders = await prisma.cutOrder.findMany({
      where: { companyId },
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      select: {
        id: true,
        cycleKey: true,
        message: true,
        status: true,
        cancellationNote: true,
        canceledAt: true,
        createdAt: true,
        client: { select: { id: true, name: true, phone: true, address: true } },
        meter: {
          select: {
            id: true,
            meterNumber: true,
            contract: { select: { id: true, contractNumber: true } },
          },
        },
      },
    });

    return NextResponse.json({
      orders: orders.map(({ cycleKey, meter, ...order }) => ({
        ...order,
        contract: meter.contract,
        meter: { id: meter.id, meterNumber: meter.meterNumber },
        source: cycleKey.startsWith("AUTOMATIC:")
          ? "AUTOMATIC"
          : cycleKey.startsWith("MANUAL:")
            ? "MANUAL"
            : "EXCEL_IMPORT",
      })),
    });
  } catch (error) {
    console.error("Erro ao carregar ordens de corte:", error);
    return NextResponse.json(
      { error: "Não foi possível carregar as ordens de corte." },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session || !hasCompanyRoleAccess(session.user, ["ADMIN", "CASHIER"])) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const companyId = getRequestCompanyId(request, session.user);
    if (!companyId) {
      return NextResponse.json({ error: "Seleccione uma empresa." }, { status: 400 });
    }
    const subscriptionError = await subscriptionWriteGuard(
      companyId,
      isSuperAdminEmail(session.user.email),
    );
    if (subscriptionError) return subscriptionError;

    const body = await request.json();
    const clientId = typeof body.clientId === "string" ? body.clientId : "";
    const meterId = typeof body.meterId === "string" ? body.meterId : "";
    const message = typeof body.message === "string" ? body.message.trim() : "";
    if (!clientId || !meterId || !message || message.length > 2000) {
      return NextResponse.json(
        { error: "Indique o cliente, o contador e o motivo da ordem." },
        { status: 400 },
      );
    }

    const result = await prisma.$transaction(async (transaction) => {
      const meter = await transaction.meter.findFirst({
        where: {
          id: meterId,
          companyId,
          status: "ACTIVE",
          isCurrentMeter: true,
          contract: { is: { clientId } },
        },
        select: {
          id: true,
          meterNumber: true,
          contractId: true,
          contract: {
            select: {
              client: {
                select: { id: true, name: true, phone: true, address: true },
              },
            },
          },
        },
      });
      if (!meter) {
        return {
          error: "Seleccione um contador activo deste cliente.",
          status: 409 as const,
        };
      }

      const existingOrder = await transaction.cutOrder.findFirst({
        where: { companyId, meterId, status: "PENDING" },
        select: { id: true },
      });
      if (existingOrder) {
        return {
          error: "Este contador já tem uma ordem de corte pendente.",
          status: 409 as const,
        };
      }

      const order = await transaction.cutOrder.create({
        data: {
          companyId,
          clientId,
          contractId: meter.contractId,
          meterId,
          cycleKey: `MANUAL:${randomUUID()}`,
          message,
        },
        include: {
          client: { select: { id: true, name: true, phone: true, address: true } },
          contract: { select: { id: true, contractNumber: true } },
          meter: { select: { id: true, meterNumber: true } },
        },
      });
      return { order: { ...order, source: "MANUAL" as const } };
    });

    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ order: result.order }, { status: 201 });
  } catch (error) {
    console.error("Erro ao criar ordem manual de corte:", error);
    return NextResponse.json(
      { error: "Não foi possível criar a ordem manual." },
      { status: 500 },
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session || !hasCompanyRoleAccess(session.user, ["ADMIN", "CASHIER"])) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const companyId = getRequestCompanyId(request, session.user);
    if (!companyId) {
      return NextResponse.json({ error: "Seleccione uma empresa." }, { status: 400 });
    }
    const subscriptionError = await subscriptionWriteGuard(
      companyId,
      isSuperAdminEmail(session.user.email),
    );
    if (subscriptionError) return subscriptionError;

    const body = await request.json();
    if (body.action === "cancel") {
      const note = typeof body.note === "string" ? body.note.trim() : "";
      if (typeof body.id !== "string" || !note || note.length > 1000) {
        return NextResponse.json(
          { error: "Indique uma nota de cancelamento até 1000 caracteres." },
          { status: 400 },
        );
      }

      const canceledAt = new Date();
      const updated = await prisma.cutOrder.updateMany({
        where: { id: body.id, companyId, status: "PENDING" },
        data: {
          status: "CANCELED",
          cancellationNote: note,
          canceledAt,
        },
      });
      if (updated.count !== 1) {
        return NextResponse.json(
          { error: "A ordem não está pendente ou não pertence a esta empresa." },
          { status: 409 },
        );
      }
      return NextResponse.json({ success: true, cancellationNote: note, canceledAt });
    }

    if (body.action !== "confirm-cut" || typeof body.id !== "string") {
      return NextResponse.json({ error: "Acção de ordem inválida." }, { status: 400 });
    }

    const result = await prisma.$transaction(async (transaction) => {
      const order = await transaction.cutOrder.findFirst({
        where: { id: body.id, companyId, status: "PENDING" },
        select: { id: true, clientId: true, meterId: true },
      });
      if (!order) {
        return {
          error: "Ordem pendente não encontrada.",
          status: 404 as const,
        };
      }

      const meter = await transaction.meter.findFirst({
        where: {
          id: order.meterId,
          companyId,
          status: "ACTIVE",
          isCurrentMeter: true,
          contract: { is: { clientId: order.clientId } },
        },
        select: { id: true },
      });
      if (!meter) {
        return {
          error: "O contador já não está activo ou não pertence ao cliente.",
          status: 409 as const,
        };
      }

      const cutConfirmedAt = new Date();
      const updatedMeter = await transaction.meter.updateMany({
        where: { id: meter.id, status: "ACTIVE", isCurrentMeter: true },
        data: { status: "INACTIVE", cutConfirmedAt },
      });
      if (updatedMeter.count !== 1) {
        return {
          error: "O contador já não está activo.",
          status: 409 as const,
        };
      }

      await transaction.cutOrder.update({
        where: { id: order.id },
        data: { status: "COMPLETED" },
      });
      return { meterId: meter.id };
    });

    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ success: true, meterId: result.meterId });
  } catch (error) {
    console.error("Erro ao confirmar ordem de corte:", error);
    return NextResponse.json(
      { error: "Não foi possível confirmar o corte." },
      { status: 500 },
    );
  }
}
