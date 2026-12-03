import { auth } from "@/lib/auth";
import { NextResponse } from "next/server";
import { isValidEmail, normalizeEmail } from "@/lib/email";
import {
  MOZAMBIQUE_PHONE_ERROR,
  isValidMozambiquePhone,
} from "@/lib/mozambique-contact";
import { prisma } from "@/lib/prisma";
import { subscriptionWriteGuard } from "@/lib/subscription";
import { getRequestCompanyId, hasCompanyRoleAccess } from "@/lib/super-admin-company";
import { isSuperAdminEmail } from "@/lib/super-admin";
import {
  DUPLICATE_CLIENT_EMAIL_ERROR,
  isDuplicateClientEmailError,
} from "@/lib/client-email";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const loadAll = searchParams.get("all") === "true";
    const pageParam = searchParams.get("page");
    const search = searchParams.get("search") || "";
    const pageSize = 7;

    // Garante que page é um número válido
    const page =
      Number.isNaN(Number(pageParam)) || !pageParam ? 1 : Number(pageParam);

    const session = await auth.api.getSession({
      headers: request.headers,
    });

    if (!session || !hasCompanyRoleAccess(session.user, ["ADMIN", "CASHIER"])) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const companyId = getRequestCompanyId(request, session.user);
    if (!companyId) return NextResponse.json({ error: "Seleccione uma empresa." }, { status: 400 });

    const searchFilter = search
      ? {
          OR: [
            { name: { contains: search, mode: "insensitive" as const } },
            ...(Number.isInteger(Number.parseInt(search))
              ? [{ nrContrato: Number.parseInt(search) }]
              : []),
          ],
        }
      : undefined;

    // Total de clientes
    const total = await prisma.client.count({
      where: { companyId, ...(searchFilter ?? {}) },
    });

    // Paginação segura
    const clients = await prisma.client.findMany({
      where: { companyId, ...(searchFilter ?? {}) },
      orderBy: { createdAt: "desc" },
      ...(!loadAll && { skip: (page - 1) * pageSize, take: pageSize }),

      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        address: true,
        createdAt: true,
        connectionDate: true,
        isActive:true,

        contracts: {
          select: {
            id: true,
            contractNumber: true,
            isActive: true,
            startDate: true,
            endDate: true,

            meters: {
              select: {
                id: true,
                meterNumber: true,
                serialNumber: true,
                status: true,
                installationDate: true,
                isCurrentMeter: true,
                cutConfirmedAt: true,
              },
            },
          },
        },
        cutNotices: {
          select: { id: true, source: true, status: true, createdAt: true },
        },
        cutOrders: {
          select: {
            id: true,
            status: true,
            createdAt: true,
            meter: { select: { meterNumber: true } },
          },
        },
        _count: {
          select: {
            contracts: true,
            cutNotices: true,
            cutOrders: true,
            invoices: true,
            payments: true,
            readings: true,
          },
        },
      },
    });

    const totalPages = Math.ceil(total / pageSize);

    return NextResponse.json({
      clients: clients.map(({ _count, ...client }) => ({
        ...client,
        hasLinkedRecords: Object.values(_count).some((count) => count > 0),
      })),
      page,
      pageSize,
      total,
      totalPages,
    });
  } catch (error) {
    console.error("Error fetching clients:", error);
    return NextResponse.json(
      { error: "Failed to fetch clients" },
      { status: 500 }
    );
  }
}

async function generateUniqueContractNumber(companyId: string) {
  let number = 0;
  let exists = true;

  while (exists) {
    number = Math.floor(100000 + Math.random() * 900000);

    const contract = await prisma.contract.findFirst({
      where: { companyId, contractNumber: number },
    });

    exists = !!contract;
  }

  return number;
}

export async function POST(request: Request) {
  try {
    const session = await auth.api.getSession({
      headers: request.headers,
    });

    if (!session || !hasCompanyRoleAccess(session.user, ["ADMIN", "CASHIER"])) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const companyId = getRequestCompanyId(request, session.user);
    if (!companyId) return NextResponse.json({ error: "Seleccione uma empresa." }, { status: 400 });
    const isSuperAdmin = isSuperAdminEmail(session.user.email);
    const subscriptionError = await subscriptionWriteGuard(companyId, isSuperAdmin);
    if (subscriptionError) return subscriptionError;

    const data = await request.json();

    const { name, address, meterNumber, serialNumber, currentReading } = data;
    const phone = typeof data?.phone === "string" ? data.phone.trim() : "";
    const email = normalizeEmail(data.email);

    if (!name || !email || !phone || !address) {
      return NextResponse.json({ error: "Preencha todos os campos obrigatórios do cliente." }, { status: 400 });
    }
    if (!isValidEmail(email)) {
      return NextResponse.json({ error: "Introduza um endereço de e-mail válido para o cliente." }, { status: 400 });
    }
    const duplicateEmail = await prisma.client.findFirst({
      where: {
        companyId,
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
    if (!isValidMozambiquePhone(phone)) {
      return NextResponse.json({ error: MOZAMBIQUE_PHONE_ERROR }, { status: 400 });
    }

    const contractNumber = await generateUniqueContractNumber(
      companyId
    );

    const client = await prisma.client.create({
      data: {
        companyId,
        createdById: session.user.id,
        name,
        email,
        phone,
        address,

        contracts: {
          create: {
            companyId,
            contractNumber,
            isActive: true,

            meters: {
              create: {
                companyId,
                meterNumber,
                serialNumber,
                lastReading: currentReading,
                status: "ACTIVE",
                installationDate: new Date(),
                isCurrentMeter: true,
              },
            },
          },
        },
      },

      include: {
        contracts: {
          include: {
            meters: true,
          },
        },
      },
    });

    return NextResponse.json(client);
  } catch (error) {
    if (isDuplicateClientEmailError(error)) {
      return NextResponse.json(
        { error: DUPLICATE_CLIENT_EMAIL_ERROR, code: "CLIENT_EMAIL_ALREADY_EXISTS" },
        { status: 409 },
      );
    }
    console.error("Error creating client:", error);
    return NextResponse.json(
      { error: "Erro ao criar cliente" },
      { status: 500 }
    );
  }
}
