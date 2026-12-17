import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers })
  if (!session) {
    return NextResponse.json({ error: "Inicie sessão para consultar o perfil." }, { status: 401 })
  }

  try {
    const accounts = await prisma.account.findMany({
      where: { userId: session.user.id },
      select: { providerId: true, password: true },
    })

    return NextResponse.json({
      providers: [...new Set(accounts.map((account) => account.providerId))],
      hasPassword: accounts.some(
        (account) => account.providerId === "credential" && Boolean(account.password),
      ),
    })
  } catch (error) {
    console.error("Falha ao carregar os métodos de autenticação do perfil:", error)
    return NextResponse.json(
      { error: "Não foi possível carregar os métodos de autenticação." },
      { status: 500 },
    )
  }
}
