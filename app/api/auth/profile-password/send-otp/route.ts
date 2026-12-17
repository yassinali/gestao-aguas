import { randomBytes, randomUUID } from "node:crypto"
import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { hashOtpLoginTicket } from "@/lib/auth-otp"
import { prisma } from "@/lib/prisma"

export async function POST(request: Request) {
  try {
    const session = await auth.api.getSession({ headers: request.headers })
    if (!session) {
      return NextResponse.json({ error: "Inicie sessão para alterar a palavra-passe." }, { status: 401 })
    }

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { id: true, email: true, isActive: true },
    })
    if (!user?.isActive) {
      return NextResponse.json({ error: "Esta conta está bloqueada." }, { status: 403 })
    }

    const linkedProviders = await prisma.account.findMany({
      where: { userId: user.id },
      select: { providerId: true },
    })
    if (linkedProviders.length === 0) {
      return NextResponse.json(
        { error: "Não foi possível encontrar os métodos de autenticação desta conta." },
        { status: 400 },
      )
    }

    const ticket = randomBytes(32).toString("base64url")
    const identifier = `otp-send-ticket:${user.email}`
    await prisma.verification.deleteMany({ where: { identifier } })
    await prisma.verification.create({
      data: {
        id: randomUUID(),
        identifier,
        value: hashOtpLoginTicket(ticket),
        expiresAt: new Date(Date.now() + 60 * 1000),
      },
    })

    const headers = new Headers(request.headers)
    headers.set("x-otp-send-ticket", ticket)
    await auth.api.sendVerificationOTP({
      body: { email: user.email, type: "email-verification" },
      headers,
    })

    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error("Falha ao enviar OTP para alteração de palavra-passe:", error)
    return NextResponse.json(
      { error: "Não foi possível enviar o código de confirmação." },
      { status: 500 },
    )
  }
}
