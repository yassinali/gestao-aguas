import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";
import { subscriptionWriteGuard } from "@/lib/subscription";
import { getRequestCompanyId, hasCompanyRoleAccess } from "@/lib/super-admin-company";
import { isSuperAdminEmail } from "@/lib/super-admin";

export async function GET(request: Request) {
  try {
    const session = await auth.api.getSession({
      headers: request.headers,
    });

    if (!session || !hasCompanyRoleAccess(session.user, ["ADMIN", "CASHIER"])) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const companyId = getRequestCompanyId(request, session.user);
    if (!companyId) return NextResponse.json({ error: "Seleccione uma empresa." }, { status: 400 });

    const meters = await prisma.meter.findMany({
      where: { companyId },
      include: {
        contract: {
          select: {
            client: {
              select: {
                id: true,
                name: true,
                email: true,
              },
            },
          },
        },
      },
      orderBy: { installationDate: "desc" },
    });

    console.log("Fetched meters:", JSON.stringify(meters, null, 2));

    return NextResponse.json({ meters });
  } catch (error) {
    console.error(" Error fetching meters:", error);
    return NextResponse.json(
      { error: "Failed to fetch meters" },
      { status: 500 }
    );
  }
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

    const body = await request.json();
    const {
      clientId,
      meterNumber,
      serialNumber,
      replacedMeterId,
    } = body;

    if (!clientId || !meterNumber || !serialNumber) {
      return NextResponse.json(
        { error: "Missing required fields" },
        { status: 400 }
      );
    }

    console.log("Creating meter with data:", replacedMeterId);

   if (replacedMeterId) {
  try {
    const replacedMeter = await prisma.meter.findFirst({
      where: { id: replacedMeterId, companyId },
      select: { id: true },
    });
    if (!replacedMeter) {
      return NextResponse.json({ error: "Contador a substituir não encontrado nesta empresa." }, { status: 404 });
    }

    // Atualiza o contador que está a ser substituído
    const contadorTeste = await prisma.meter.update({
      where: { id: replacedMeterId },
      data: {
        status: "REPLACED",
        isCurrentMeter: false,
        replacedAt: new Date(),
        replacedByUserId: session.user.id,
        replacementReason: "Routine replacement",
        // Mantemos replacedById, que é a forma correta de linkar à relação
        replacedById: undefined, // ainda não existe o novo contador, será atualizado depois
      },
    });

    console.log("Dados gravados no contador substituído:", contadorTeste);

  } catch (err) {
    console.error("Erro ao atualizar contador substituído:", err);

    return NextResponse.json(
      { error: "Failed to update replaced meter", details: err },
      { status: 500 }
    );
  }
}


   

    const contract = await prisma.contract.findFirst({
      where: {
        clientId,
        companyId,
      },
    });
    if (!contract) return NextResponse.json({ error: "Cliente não encontrado nesta empresa." }, { status: 404 });

    const meter = await prisma.meter.create({
      data: {
        meterNumber,
        serialNumber,
        contractId: contract.id,
        companyId,
        status: "ACTIVE",
        isCurrentMeter: true,
        installationDate: new Date(),

        ...(replacedMeterId && { replacedById: replacedMeterId }),
      },
      include: {
        contract: {
          select: {
            client: {
              select: {
                id: true,
                name: true,
                email: true,
              },
            },
          },
        },
      },
    });

    return NextResponse.json(meter, { status: 201 });
  } catch (error) {
    console.error(" Error creating meter:", error);

    if ((error as any).code === "P2002") {
      return NextResponse.json(
        { error: "Número de contador ou série já existe" },
        { status: 400 }
      );
    }

    return NextResponse.json(
      { error: "Failed to create meter" },
      { status: 500 }
    );
  }
}
