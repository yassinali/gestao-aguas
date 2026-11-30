import { auth } from "@/lib/auth";
import { isSuperAdminEmail } from "@/lib/super-admin";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

const REOPEN_WINDOW_MS = 4 * 24 * 60 * 60 * 1000;

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return NextResponse.json({ error: "Inicie sessão." }, { status: 401 });

  const { id } = await context.params;
  const ticket = await prisma.supportTicket.findUnique({
    where: { id },
    select: {
      id: true,
      title: true,
      status: true,
      createdById: true,
      closedAt: true,
      createdAt: true,
      updatedAt: true,
      createdBy: {
        select: {
          id: true,
          name: true,
          email: true,
          company: { select: { name: true } },
        },
      },
    },
  });

  if (!ticket) return NextResponse.json({ error: "Ticket não encontrado." }, { status: 404 });

  const isSuperAdmin = isSuperAdminEmail(session.user.email);
  if (!isSuperAdmin && ticket.createdById !== session.user.id) {
    return NextResponse.json({ error: "Não tem acesso a este ticket." }, { status: 403 });
  }

  const afterParam = new URL(request.url).searchParams.get("after");
  const after = afterParam ? new Date(afterParam) : null;
  if (afterParam && (!after || Number.isNaN(after.getTime()))) {
    return NextResponse.json({ error: "Parâmetro de atualização inválido." }, { status: 400 });
  }

  const messages = await prisma.ticketMessage.findMany({
    where: {
      ticketId: id,
      ...(after && { createdAt: { gt: after } }),
    },
    orderBy: { createdAt: "asc" },
    include: {
      sender: { select: { id: true, name: true, email: true } },
      attachments: {
        select: { id: true, fileName: true, mimeType: true, byteSize: true, base64Data: true },
      },
    },
  });

  return NextResponse.json({
    ticket: {
      id: ticket.id,
      title: ticket.title,
      status: ticket.status,
      createdById: ticket.createdById,
      closedAt: ticket.closedAt,
      createdAt: ticket.createdAt,
      updatedAt: ticket.updatedAt,
      createdBy: {
        id: ticket.createdBy.id,
        name: ticket.createdBy.name,
        email: isSuperAdmin ? ticket.createdBy.email : undefined,
        companyName: ticket.createdBy.company?.name ?? null,
      },
    },
    messages: messages.map(({ sender, ...message }) => ({
      ...message,
      sender: {
        id: sender.id,
        name: sender.name,
        isSuperAdmin: isSuperAdminEmail(sender.email),
      },
    })),
  });
}

export async function PATCH(request: Request, context: RouteContext) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return NextResponse.json({ error: "Inicie sessão." }, { status: 401 });

  const { id } = await context.params;
  const isSuperAdmin = isSuperAdminEmail(session.user.email);

  try {
    const body = await request.json();
    if (body?.action !== "close" && body?.action !== "reopen") {
      return NextResponse.json({ error: "Acção inválida." }, { status: 400 });
    }

    const ticket = await prisma.supportTicket.findUnique({
      where: { id },
      select: { id: true, status: true, createdById: true, closedAt: true },
    });
    if (!ticket) return NextResponse.json({ error: "Ticket não encontrado." }, { status: 404 });

    if (body.action === "close") {
      if (!isSuperAdmin) {
        return NextResponse.json({ error: "Apenas o superadministrador pode encerrar tickets." }, { status: 403 });
      }
      if (ticket.status !== "OPEN") {
        return NextResponse.json({ error: "Este ticket já está encerrado." }, { status: 409 });
      }

      const updated = await prisma.supportTicket.updateMany({
        where: { id, status: "OPEN" },
        data: { status: "CLOSED", closedAt: new Date() },
      });
      if (updated.count !== 1) {
        return NextResponse.json({ error: "O estado do ticket foi alterado. Actualize a página." }, { status: 409 });
      }
    } else {
      if (!isSuperAdmin && ticket.createdById !== session.user.id) {
        return NextResponse.json({ error: "Não tem acesso a este ticket." }, { status: 403 });
      }
      if (ticket.status !== "CLOSED" || !ticket.closedAt) {
        return NextResponse.json({ error: "Este ticket não está encerrado." }, { status: 409 });
      }
      if (Date.now() - ticket.closedAt.getTime() > REOPEN_WINDOW_MS) {
        return NextResponse.json({ error: "O prazo de 4 dias para reabrir este ticket terminou." }, { status: 409 });
      }

      const updated = await prisma.supportTicket.updateMany({
        where: { id, status: "CLOSED", closedAt: ticket.closedAt },
        data: { status: "OPEN", closedAt: null },
      });
      if (updated.count !== 1) {
        return NextResponse.json({ error: "O estado do ticket foi alterado. Actualize a página." }, { status: 409 });
      }
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Erro ao alterar o estado do ticket:", error);
    return NextResponse.json({ error: "Não foi possível actualizar o estado do ticket." }, { status: 500 });
  }
}
