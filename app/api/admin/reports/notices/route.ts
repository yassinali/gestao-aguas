import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getRequestCompanyId, hasCompanyRoleAccess } from "@/lib/super-admin-company";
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
      include: {
        client: {
          select: { id: true, name: true, phone: true, email: true, address: true },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({
      notices: notices.map((notice) => ({
        ...notice,
        debtAmount: Number(notice.debtAmount),
      })),
    });
  } catch (error) {
    console.error("Erro ao carregar avisos de corte:", error);
    return NextResponse.json({ error: "Não foi possível carregar os avisos." }, { status: 500 });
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
