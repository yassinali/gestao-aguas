import { prisma } from "@/lib/prisma";
import { verifyMarketingUnsubscribeToken } from "@/lib/marketing";
import { NextResponse } from "next/server";

function htmlResponse(content: string, status = 200) {
  return new NextResponse(
    `<!doctype html><html lang="pt"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>AquaFlow</title><body style="font-family:Arial,sans-serif;max-width:560px;margin:12vh auto;padding:24px;color:#1f2937">${content}</body></html>`,
    {
      status,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      },
    },
  );
}

function getUserId(request: Request) {
  const token = new URL(request.url).searchParams.get("token");
  return token ? verifyMarketingUnsubscribeToken(token) : null;
}

export async function GET(request: Request) {
  try {
    const userId = getUserId(request);
    if (!userId) {
      return htmlResponse("<h1>Link inválido</h1><p>Não foi possível validar o link de descadastro.</p>", 400);
    }

    return htmlResponse(
      `<h1>Cancelar e-mails de marketing?</h1><p>Deixará de receber mensagens de marketing da AquaFlow. As mensagens importantes sobre a sua conta continuam a ser enviadas.</p><form method="post" action="/api/marketing/unsubscribe?token=${encodeURIComponent(new URL(request.url).searchParams.get("token") ?? "")}"><button style="background:#176b4d;color:white;border:0;border-radius:6px;padding:12px 18px;font-size:16px;cursor:pointer">Confirmar descadastro</button></form>`,
    );
  } catch (error) {
    console.error("Falha ao validar link de descadastro:", error);
    return htmlResponse("<h1>Não foi possível validar o link</h1><p>Tente novamente mais tarde.</p>", 500);
  }
}

export async function POST(request: Request) {
  try {
    const userId = getUserId(request);
    if (!userId) {
      return htmlResponse("<h1>Link inválido</h1><p>Não foi possível validar o link de descadastro.</p>", 400);
    }

    await prisma.user.updateMany({
      where: { id: userId, marketingEmailOptIn: true },
      data: {
        marketingEmailOptIn: false,
        marketingEmailOptOutAt: new Date(),
      },
    });

    return htmlResponse("<h1>Descadastro confirmado</h1><p>Não enviaremos mais e-mails de marketing para este endereço.</p>");
  } catch (error) {
    console.error("Falha ao processar descadastro de marketing:", error);
    return htmlResponse("<h1>Não foi possível concluir o descadastro</h1><p>Tente novamente mais tarde.</p>", 500);
  }
}
