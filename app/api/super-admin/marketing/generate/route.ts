import { auth } from "@/lib/auth";
import { generateMarketingDraft } from "@/lib/marketing";
import { isSuperAdminEmail } from "@/lib/super-admin";
import { NextResponse } from "next/server";

export const maxDuration = 60;

export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session || !isSuperAdminEmail(session.user.email)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  }

  if (
    typeof body !== "object" ||
    body === null ||
    !("prompt" in body) ||
    typeof body.prompt !== "string" ||
    !body.prompt.trim() ||
    body.prompt.length > 4000
  ) {
    return NextResponse.json(
      { error: "Descreva o e-mail pretendido (máximo de 4.000 caracteres)." },
      { status: 400 },
    );
  }

  try {
    const draft = await generateMarketingDraft(body.prompt.trim());
    return NextResponse.json(draft, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("Falha ao gerar rascunho de marketing:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Não foi possível gerar o rascunho.",
      },
      { status: 502 },
    );
  }
}
