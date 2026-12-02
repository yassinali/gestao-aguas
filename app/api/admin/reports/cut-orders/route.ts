import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { getRequestCompanyId, hasCompanyRoleAccess } from "@/lib/super-admin-company";
import { prisma } from "@/lib/prisma";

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
        message: true,
        status: true,
        createdAt: true,
        client: { select: { id: true, name: true, phone: true } },
        meter: { select: { id: true, meterNumber: true } },
      },
    });

    return NextResponse.json({ orders });
  } catch (error) {
    console.error("Erro ao carregar ordens de corte:", error);
    return NextResponse.json(
      { error: "Não foi possível carregar as ordens de corte." },
      { status: 500 },
    );
  }
}
