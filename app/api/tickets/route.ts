import { auth } from "@/lib/auth";
import { parseTicketImages } from "@/lib/ticket-images";
import { isSuperAdminEmail } from "@/lib/super-admin";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return NextResponse.json({ error: "Inicie sessão." }, { status: 401 });

  const isSuperAdmin = isSuperAdminEmail(session.user.email);
  const requestedScope = new URL(request.url).searchParams.get("scope");
  if (requestedScope && requestedScope !== "mine") {
    return NextResponse.json({ error: "Filtro de tickets inválido." }, { status: 400 });
  }
  const onlyMine = requestedScope === "mine";
  const tickets = await prisma.supportTicket.findMany({
    where: isSuperAdmin && !onlyMine ? undefined : { createdById: session.user.id },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      title: true,
      status: true,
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
      messages: {
        take: 1,
        orderBy: { createdAt: "desc" },
        select: { content: true, createdAt: true },
      },
    },
  });

  return NextResponse.json({
    tickets: tickets.map(({ createdBy, ...ticket }) => ({
      ...ticket,
      createdBy: {
        id: createdBy.id,
        name: createdBy.name,
        email: isSuperAdmin ? createdBy.email : undefined,
        companyName: createdBy.company?.name ?? null,
      },
      latestMessage: ticket.messages[0] ?? null,
      messages: undefined,
    })),
  });
}

export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return NextResponse.json({ error: "Inicie sessão." }, { status: 401 });

  try {
    const body = await request.json();
    const title = typeof body?.title === "string" ? body.title.trim() : "";
    const content = typeof body?.content === "string" ? body.content.trim() : "";
    const parsedImages = parseTicketImages(body?.images);

    if (!title || title.length > 160) {
      return NextResponse.json({ error: "O assunto é obrigatório e deve ter até 160 caracteres." }, { status: 400 });
    }
    if (content.length > 10000) {
      return NextResponse.json({ error: "A descrição deve ter até 10.000 caracteres." }, { status: 400 });
    }
    if (!content && !parsedImages.images?.length) {
      return NextResponse.json({ error: "Escreva a mensagem inicial ou anexe uma imagem." }, { status: 400 });
    }
    if (parsedImages.error) {
      return NextResponse.json({ error: parsedImages.error }, { status: 400 });
    }

    const ticket = await prisma.supportTicket.create({
      data: {
        title,
        createdById: session.user.id,
        messages: {
          create: {
            senderId: session.user.id,
            content,
            attachments: { create: parsedImages.images },
          },
        },
      },
      select: { id: true },
    });

    return NextResponse.json({ ticket }, { status: 201 });
  } catch (error) {
    console.error("Erro ao criar ticket:", error);
    return NextResponse.json({ error: "Não foi possível criar o ticket." }, { status: 500 });
  }
}
