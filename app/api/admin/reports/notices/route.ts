import { randomUUID } from "node:crypto";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isSuperAdminEmail } from "@/lib/super-admin";
import { getRequestCompanyId, hasCompanyRoleAccess } from "@/lib/super-admin-company";
import { subscriptionWriteGuard } from "@/lib/subscription";
import { NextResponse } from "next/server";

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

    const notices = await prisma.cutNotice.findMany({
      where: { companyId },
      select: {
        id: true,
        clientId: true,
        contractId: true,
        meterId: true,
        cycleKey: true,
        source: true,
        message: true,
        debtAmount: true,
        overdueInvoiceCount: true,
        overdueDays: true,
        status: true,
        deliveredAt: true,
        resolvedAt: true,
        cancellationNote: true,
        canceledAt: true,
        createdAt: true,
        updatedAt: true,
        client: {
          select: {
            id: true,
            name: true,
            phone: true,
            email: true,
            address: true,
            contracts: {
              select: {
                id: true,
                contractNumber: true,
                meters: {
                  select: {
                    id: true,
                    meterNumber: true,
                    serialNumber: true,
                    status: true,
                    isCurrentMeter: true,
                  },
                },
              },
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });
    const invoices = await prisma.invoice.findMany({
      where: {
        companyId,
        id: { in: notices.map((notice) => notice.cycleKey) },
      },
      select: {
        id: true,
        contractId: true,
        meterId: true,
        clients: { select: { id: true } },
      },
    });
    const invoicesById = new Map(invoices.map((invoice) => [invoice.id, invoice]));

    return NextResponse.json({
      notices: notices.map((notice) => {
        const { contracts, ...client } = notice.client;
        const invoice = invoicesById.get(notice.cycleKey);
        const invoiceForClient = invoice?.clients.some(
          (invoiceClient) => invoiceClient.id === notice.clientId,
        )
          ? invoice
          : null;
        const contract =
          contracts.find((item) => item.id === notice.contractId) ??
          contracts.find((item) => item.id === invoiceForClient?.contractId);
        const meters = contracts.flatMap((item) =>
          item.meters.map((meter) => ({ ...meter, contractId: item.id })),
        );
        const meter =
          meters.find((item) => item.id === notice.meterId) ??
          meters.find((item) => item.id === invoiceForClient?.meterId) ??
          meters.find(
            (item) => item.isCurrentMeter && item.status === "ACTIVE",
          ) ??
          meters.find((item) => item.isCurrentMeter) ??
          meters[0] ??
          null;
        const selectedContract =
          contract ?? contracts.find((item) => item.id === meter?.contractId) ?? null;

        return {
          ...notice,
          contract: selectedContract
            ? { id: selectedContract.id, contractNumber: selectedContract.contractNumber }
            : null,
          meter: meter
            ? {
                id: meter.id,
                meterNumber: meter.meterNumber,
                serialNumber: meter.serialNumber,
              }
            : null,
          client: {
            ...client,
            meterNumbers: meters.map((item) => item.meterNumber),
            meters,
          },
          debtAmount: Number(notice.debtAmount),
        };
      }),
    });
  } catch (error) {
    console.error("Erro ao carregar avisos de corte:", error);
    return NextResponse.json({ error: "Não foi possível carregar os avisos." }, { status: 500 });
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
        { error: "Indique o cliente, o contador e uma mensagem até 2000 caracteres." },
        { status: 400 },
      );
    }

    const result = await prisma.$transaction(async (transaction) => {
      const client = await transaction.client.findFirst({
        where: { id: clientId, companyId },
        select: {
          id: true,
          name: true,
          phone: true,
          email: true,
          address: true,
          contracts: {
            select: {
              id: true,
              contractNumber: true,
              meters: {
                where: { isCurrentMeter: true, status: "ACTIVE" },
                select: {
                  id: true,
                  meterNumber: true,
                  status: true,
                  isCurrentMeter: true,
                },
              },
            },
          },
        },
      });
      if (!client) {
        return { error: "Cliente não encontrado nesta empresa.", status: 404 as const };
      }

      const meters = client.contracts.flatMap((contract) => contract.meters);
      if (meters.length === 0) {
        return {
          error: "O cliente não tem um contador activo para associar ao aviso.",
          status: 409 as const,
        };
      }
      const selectedMeter = meters.find((meter) => meter.id === meterId);
      const selectedContract = client.contracts.find((contract) =>
        contract.meters.some((meter) => meter.id === meterId),
      );
      if (!selectedMeter || !selectedContract) {
        return {
          error: "Seleccione um contador activo deste cliente.",
          status: 409 as const,
        };
      }

      const notice = await transaction.cutNotice.create({
        data: {
          companyId,
          clientId,
          contractId: selectedContract.id,
          meterId: selectedMeter.id,
          cycleKey: `MANUAL:${randomUUID()}`,
          source: "MANUAL",
          message,
          debtAmount: 0,
          overdueInvoiceCount: 0,
          overdueDays: 0,
        },
      });

      return {
        notice: {
          ...notice,
          debtAmount: Number(notice.debtAmount),
          client: {
            id: client.id,
            name: client.name,
            phone: client.phone,
            email: client.email,
            address: client.address,
            meterNumbers: meters.map((meter) => meter.meterNumber),
            meters,
          },
        },
      };
    });

    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ notice: result.notice }, { status: 201 });
  } catch (error) {
    console.error("Erro ao criar aviso manual de corte:", error);
    return NextResponse.json(
      { error: "Não foi possível criar o aviso manual." },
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

    const body = await request.json();
    if (body.action === "cancel") {
      const note = typeof body.note === "string" ? body.note.trim() : "";
      if (typeof body.id !== "string" || !note || note.length > 1000) {
        return NextResponse.json(
          { error: "Indique uma nota de cancelamento até 1000 caracteres." },
          { status: 400 },
        );
      }

      const subscriptionError = await subscriptionWriteGuard(
        companyId,
        isSuperAdminEmail(session.user.email),
      );
      if (subscriptionError) return subscriptionError;

      const canceledAt = new Date();
      const updated = await prisma.cutNotice.updateMany({
        where: {
          id: body.id,
          companyId,
          status: { in: ["PENDING", "DELIVERED"] },
        },
        data: {
          status: "CANCELED",
          cancellationNote: note,
          canceledAt,
        },
      });
      if (updated.count !== 1) {
        return NextResponse.json(
          { error: "O aviso já não pode ser cancelado ou não pertence a esta empresa." },
          { status: 409 },
        );
      }
      return NextResponse.json({ success: true, cancellationNote: note, canceledAt });
    }

    if (body.action === "confirm-cut") {
      if (typeof body.id !== "string" || typeof body.meterId !== "string") {
        return NextResponse.json(
          { error: "Indique o aviso e o contador a desligar." },
          { status: 400 },
        );
      }

      const subscriptionError = await subscriptionWriteGuard(
        companyId,
        isSuperAdminEmail(session.user.email),
      );
      if (subscriptionError) return subscriptionError;

      const result = await prisma.$transaction(async (transaction) => {
        const notice = await transaction.cutNotice.findFirst({
          where: { id: body.id, companyId },
          select: { clientId: true, source: true, status: true },
        });
        if (!notice) {
          return { error: "Aviso não encontrado.", status: 404 as const };
        }
        if (notice.source === "EXCEL_IMPORT" || notice.status !== "DELIVERED") {
          return {
            error: "Só é possível confirmar o corte de um aviso entregue.",
            status: 409 as const,
          };
        }

        const meter = await transaction.meter.findFirst({
          where: {
            id: body.meterId,
            companyId,
            status: "ACTIVE",
            isCurrentMeter: true,
            contract: { is: { clientId: notice.clientId } },
          },
          select: { id: true },
        });
        if (!meter) {
          return {
            error: "O contador activo não pertence a este cliente.",
            status: 409 as const,
          };
        }

        const updated = await transaction.meter.updateMany({
          where: { id: meter.id, status: "ACTIVE", isCurrentMeter: true },
          data: { status: "INACTIVE", cutConfirmedAt: new Date() },
        });
        if (updated.count !== 1) {
          return {
            error: "O contador já não está activo.",
            status: 409 as const,
          };
        }
        return { meterId: meter.id };
      });

      if ("error" in result) {
        return NextResponse.json(
          { error: result.error },
          { status: result.status },
        );
      }
      return NextResponse.json({ success: true, meterId: result.meterId });
    }

    if (body.action !== "mark-delivered" || typeof body.id !== "string") {
      return NextResponse.json({ error: "Acção de aviso inválida." }, { status: 400 });
    }

    const updated = await prisma.cutNotice.updateMany({
      where: { id: body.id, companyId, status: "PENDING" },
      data: { status: "DELIVERED", deliveredAt: new Date() },
    });
    if (updated.count !== 1) {
      return NextResponse.json(
        { error: "O aviso não está pendente ou não pertence a esta empresa." },
        { status: 409 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Erro ao actualizar aviso de corte:", error);
    return NextResponse.json({ error: "Não foi possível actualizar o aviso." }, { status: 500 });
  }
}
