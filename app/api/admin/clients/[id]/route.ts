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
        contracts: {
          include: {
            meters: {
              orderBy: {
                createdAt: "desc",
              },
            },
          },
        },
      },
    });

    if (!client) {
      return NextResponse.json({ error: "Client not found" }, { status: 404 });
    }

    console.log("Fetched client:", JSON.stringify(client, null, 2));

    return NextResponse.json({ client });
  } catch (error) {
    console.error("Error fetching client:", error);
    return NextResponse.json(
      { error: "Failed to fetch client" },
      { status: 500 }
    );
  }
}
