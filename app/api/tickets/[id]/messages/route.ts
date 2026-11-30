import { auth } from "@/lib/auth";
import { parseTicketImages } from "@/lib/ticket-images";
import { isSuperAdminEmail } from "@/lib/super-admin";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return NextResponse.json({ error: "Inicie sessão." }, { status: 401 });

  const { id } = await context.params;

  try {
    const body = await request.json();
    const content = typeof body?.content === "string" ? body.content.trim() : "";
    const parsedImages = parseTicketImages(body?.images);

    if (content.length > 10000) {
      return NextResponse.json({ error: "A mensagem deve ter até 10.000 caracteres." }, { status: 400 });
    }
    if (!content && !parsedImages.images?.length) {
      return NextResponse.json({ error: "Escreva uma mensagem ou anexe uma imagem." }, { status: 400 });
    }
    if (parsedImages.error) {
      return NextResponse.json({ error: parsedImages.error }, { status: 400 });
    }

    const ticket = await prisma.supportTicket.findUnique({
      where: { id },
      select: { id: true, status: true, createdById: true },
    });
    if (!ticket) return NextResponse.json({ error: "Ticket não encontrado." }, { status: 404 });

    const isSuperAdmin = isSuperAdminEmail(session.user.email);
    if (!isSuperAdmin && ticket.createdById !== session.user.id) {
      return NextResponse.json({ error: "Não tem acesso a este ticket." }, { status: 403 });
    }
    if (ticket.status !== "OPEN") {
      return NextResponse.json({ error: "Reabra o ticket antes de enviar uma mensagem." }, { status: 409 });
    }

    const message = await prisma.ticketMessage.create({
      data: {
        ticketId: id,
        senderId: session.user.id,
        content,
        attachments: { create: parsedImages.images },
      },
      include: {
        sender: { select: { id: true, name: true, email: true } },
        attachments: {
          select: { id: true, fileName: true, mimeType: true, byteSize: true, base64Data: true },
        },
      },
    });

    const { sender, ...messageData } = message;
    return NextResponse.json({
      message: {
        ...messageData,
        sender: {
          id: sender.id,
          name: sender.name,
          isSuperAdmin: isSuperAdminEmail(sender.email),
        },
      },
    }, { status: 201 });
  } catch (error) {
    console.error("Erro ao enviar mensagem no ticket:", error);
    return NextResponse.json({ error: "Não foi possível enviar a mensagem." }, { status: 500 });
  }
}
