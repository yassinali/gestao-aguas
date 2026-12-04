import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isSuperAdminEmail } from "@/lib/super-admin";
import { getRequestCompanyId, hasCompanyRoleAccess } from "@/lib/super-admin-company";
import { subscriptionWriteGuard } from "@/lib/subscription";
import { NextResponse } from "next/server";

export async function POST(request: Request) {
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session || !hasCompanyRoleAccess(session.user, ["ADMIN"])) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const companyId = getRequestCompanyId(request, session.user);
    if (!companyId) {
      return NextResponse.json({ error: "Seleccione uma empresa." }, { status: 400 });
    }

    const body = await request.json();
    const invoiceId = typeof body?.invoiceId === "string" ? body.invoiceId : "";
    const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
    if (!invoiceId || !reason || reason.length > 1000) {
      return NextResponse.json(
        { error: "Indique o motivo do cancelamento (máximo de 1000 caracteres)." },
        { status: 400 },
      );
    }

    const subscriptionError = await subscriptionWriteGuard(
      companyId,
      isSuperAdminEmail(session.user.email),
    );
    if (subscriptionError) return subscriptionError;

    const result = await prisma.$transaction(async (transaction) => {
      const invoice = await transaction.invoice.findFirst({
        where: { id: invoiceId, companyId },
        select: {
          id: true,
          invoiceNumber: true,
          status: true,
          payments: { take: 1, select: { id: true } },
        },
      });

      if (!invoice) {
        return { error: "Factura não encontrada.", status: 404 as const };
      }
      if (invoice.status === "CANCELED") {
        return { error: "Esta factura já foi cancelada.", status: 409 as const };
      }
      if (invoice.status === "PAID" || invoice.payments.length > 0) {
        return {
          error: "Não é possível cancelar uma factura que tenha pagamentos registados.",
          status: 409 as const,
        };
      }
      if (invoice.status !== "PENDING" && invoice.status !== "OVERDUE") {
        return { error: "Esta factura não pode ser cancelada.", status: 409 as const };
      }

      const canceledAt = new Date();
      const updated = await transaction.invoice.updateMany({
        where: {
          id: invoice.id,
          companyId,
          status: invoice.status,
        },
        data: {
          status: "CANCELED",
          cancellationReason: reason,
          canceledAt,
        },
      });
      if (updated.count !== 1) {
        return { error: "A factura foi alterada e já não pode ser cancelada.", status: 409 as const };
      }

      await transaction.log.create({
        data: {
          companyId,
          userId: session.user.id,
          action: "CANCEL_INVOICE",
          entity: "Invoice",
          entityId: invoice.id,
          description: `Factura ${invoice.invoiceNumber} cancelada. Motivo: ${reason}`,
          ipAddress: request.headers.get("x-forwarded-for") || "unknown",
          userAgent: request.headers.get("user-agent") || "unknown",
        },
      });

      return { invoiceNumber: invoice.invoiceNumber, cancellationReason: reason, canceledAt };
    });

    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    console.error("Erro ao cancelar factura:", error);
    return NextResponse.json(
      { error: "Não foi possível cancelar a factura." },
      { status: 500 },
    );
  }
}
