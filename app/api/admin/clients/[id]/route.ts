import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { subscriptionWriteGuard } from "@/lib/subscription";
import { NextResponse, NextRequest } from "next/server";
import { getRequestCompanyId, hasCompanyRoleAccess } from "@/lib/super-admin-company";
import { isSuperAdminEmail } from "@/lib/super-admin";
import { isValidEmail, normalizeEmail } from "@/lib/email";
import {
  MOZAMBIQUE_PHONE_ERROR,
  isValidMozambiquePhone,
} from "@/lib/mozambique-contact";
import {
  DUPLICATE_CLIENT_EMAIL_ERROR,
  isDuplicateClientEmailError,
} from "@/lib/client-email";
import { Prisma } from "@prisma/client";

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params; // 👈 Agora é assíncrono

    const session = await auth.api.getSession({
      headers: request.headers,
    });

    if (!session || !hasCompanyRoleAccess(session.user, ["ADMIN"])) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const companyId = getRequestCompanyId(request, session.user);
    if (!companyId) return NextResponse.json({ error: "Seleccione uma empresa." }, { status: 400 });
    const isSuperAdmin = isSuperAdminEmail(session.user.email);
    const subscriptionError = await subscriptionWriteGuard(companyId, isSuperAdmin);
    if (subscriptionError) return subscriptionError;

    const body = await request.json();
    const { name, address } = body;
    const phone = typeof body?.phone === "string" ? body.phone.trim() : "";
    const email = normalizeEmail(body.email);

    if (!name || !email || !phone || !address) {
      return NextResponse.json(
        { error: "Missing required fields" },
        { status: 400 }
      );
    }
    if (!isValidEmail(email)) {
      return NextResponse.json({ error: "Introduza um endereço de e-mail válido para o cliente." }, { status: 400 });
    }
    if (!isValidMozambiquePhone(phone)) {
      return NextResponse.json({ error: MOZAMBIQUE_PHONE_ERROR }, { status: 400 });
    }

    const existingClient = await prisma.client.findFirst({ where: { id, companyId }, select: { id: true } });
    if (!existingClient) return NextResponse.json({ error: "Client not found" }, { status: 404 });

    const duplicateEmail = await prisma.client.findFirst({
      where: {
        companyId,
        id: { not: existingClient.id },
        email: { equals: email, mode: "insensitive" },
      },
      select: { id: true },
    });
    if (duplicateEmail) {
      return NextResponse.json(
        { error: DUPLICATE_CLIENT_EMAIL_ERROR, code: "CLIENT_EMAIL_ALREADY_EXISTS" },
        { status: 409 },
      );
    }

    const client = await prisma.client.update({
      where: { id: existingClient.id },
      data: {
        name,
        email,
        phone,
        address,
      },
    });

    await prisma.log.create({
      data: {
        companyId,
        userId: session.user.id,
        action: "UPDATE_CLIENT",
        entity: "Client",
        entityId: client.id,
        description: `Cliente "${client.name}" actualizado com o número de contrato.`,
        ipAddress: request.headers.get("x-forwarded-for") || "unknown",
        userAgent: request.headers.get("user-agent") || "unknown",
      },
    });

    return NextResponse.json({ client });
  } catch (error) {
    if (isDuplicateClientEmailError(error)) {
      return NextResponse.json(
        { error: DUPLICATE_CLIENT_EMAIL_ERROR, code: "CLIENT_EMAIL_ALREADY_EXISTS" },
        { status: 409 },
      );
    }
    console.error("Error updating client:", error);
    return NextResponse.json(
      { error: "Failed to update client" },
      { status: 500 }
    );
  }
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> } // params é uma Promise
) {
  // Desestrutura e faz await no params
  const { id } = await context.params;
  try {
    const session = await auth.api.getSession({
      headers: request.headers,
    });

    if (!session || !hasCompanyRoleAccess(session.user, ["ADMIN"])) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const companyId = getRequestCompanyId(request, session.user);
    if (!companyId) return NextResponse.json({ error: "Seleccione uma empresa." }, { status: 400 });

    const client = await prisma.client.findFirst({
      where: { id, companyId },
      include: {
        createdBy: {
          select: { id: true, name: true, email: true },
        },
        contracts: {
          include: {
            meters: {
              orderBy: [{ isCurrentMeter: "desc" }, { createdAt: "desc" }],
              include: {
                readings: {
                  orderBy: { readingDate: "desc" },
                  include: {
                    recordedBy: { select: { name: true } },
                  },
                },
              },
            },
          },
        },
        invoices: {
          orderBy: { issuanceDate: "desc" },
          include: {
            meter: { select: { meterNumber: true } },
            issuedBy: { select: { name: true } },
            reconciledEstimates: {
              include: {
                estimatedInvoice: {
                  select: {
                    invoiceNumber: true,
                    estimatedForPeriod: true,
                  },
                },
              },
            },
            payments: {
              orderBy: { paymentDate: "desc" },
              include: {
                recordedBy: { select: { name: true } },
              },
            },
          },
        },
        payments: {
          orderBy: { paymentDate: "desc" },
          include: {
            invoice: {
              select: {
                invoiceNumber: true,
                totalAmount: true,
                lateFeeAmount: true,
                status: true,
              },
            },
            recordedBy: { select: { name: true } },
          },
        },
        cutNotices: {
          orderBy: { createdAt: "desc" },
        },
      },
    });

    if (!client) {
      return NextResponse.json({ error: "Client not found" }, { status: 404 });
    }

    return NextResponse.json({ client });
  } catch (error) {
    console.error("Error fetching client:", error);
    return NextResponse.json(
      { error: "Failed to fetch client" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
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
      isSuperAdminEmail(session.user.email),
    );
    if (subscriptionError) return subscriptionError;

    const result = await prisma.$transaction(
      async (transaction) => {
        const client = await transaction.client.findFirst({
          where: { id, companyId },
          select: {
            id: true,
            _count: {
              select: {
                contracts: true,
                cutNotices: true,
                invoices: true,
                payments: true,
                readings: true,
              },
            },
          },
        });
        if (!client) return { error: "Cliente não encontrado nesta empresa.", status: 404 };
        if (Object.values(client._count).some((count) => count > 0)) {
          return {
            error: "Este cliente tem informações associadas e não pode ser eliminado.",
            status: 409,
          };
        }

        await transaction.client.delete({ where: { id: client.id } });
        return { success: true };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Erro ao eliminar cliente:", error);
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2034"
    ) {
      return NextResponse.json(
        { error: "Os registos associados ao cliente foram alterados. Tente novamente." },
        { status: 409 },
      );
    }
    return NextResponse.json({ error: "Não foi possível eliminar o cliente." }, { status: 500 });
  }
}
