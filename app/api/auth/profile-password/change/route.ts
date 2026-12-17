import { randomBytes, randomUUID } from "node:crypto"
import { APIError } from "better-auth/api"
import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { hashOtpLoginTicket } from "@/lib/auth-otp"
import { isStrongPassword, PASSWORD_POLICY_MESSAGE } from "@/lib/password-policy"
import { prisma } from "@/lib/prisma"

export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers })
  if (!session) {
    return NextResponse.json({ error: "Inicie sessão para alterar a palavra-passe." }, { status: 401 })
  }

  let body: { otp?: unknown; currentPassword?: unknown; newPassword?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 })
  }

  const otp = typeof body.otp === "string" ? body.otp.trim() : ""
  const currentPassword =
    typeof body.currentPassword === "string" ? body.currentPassword : ""
  const newPassword = typeof body.newPassword === "string" ? body.newPassword : ""
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, email: true, isActive: true },
  })
  if (!user?.isActive) {
    return NextResponse.json({ error: "Esta conta está bloqueada." }, { status: 403 })
  }

  const credentialAccount = await prisma.account.findFirst({
    where: { userId: user.id, providerId: "credential", password: { not: null } },
    select: { id: true },
  })

  if (!/^\d{6}$/.test(otp) || !newPassword || (credentialAccount && !currentPassword)) {
    return NextResponse.json(
      {
        error: credentialAccount
          ? "Preencha o código, a palavra-passe actual e a nova palavra-passe."
          : "Preencha o código OTP e a nova palavra-passe.",
      },
      { status: 400 },
    )
  }
  if (!isStrongPassword(newPassword)) {
    return NextResponse.json({ error: PASSWORD_POLICY_MESSAGE }, { status: 400 })
  }
  if (credentialAccount && currentPassword === newPassword) {
    return NextResponse.json(
      { error: "A nova palavra-passe deve ser diferente da actual." },
      { status: 400 },
    )
  }

  try {
    await auth.api.verifyEmailOTP({
      body: { email: user.email, otp },
      headers: request.headers,
    })
  } catch (error) {
    if (error instanceof APIError && error.statusCode < 500) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode })
    }
    console.error("Falha ao confirmar OTP para alteração de palavra-passe:", error)
    return NextResponse.json(
      { error: "Não foi possível confirmar o código de verificação." },
      { status: 500 },
    )
  }

  const ticket = randomBytes(32).toString("base64url")
  await prisma.verification.deleteMany({
    where: { identifier: `otp-password-change:${user.id}` },
  })
  await prisma.verification.create({
    data: {
      id: randomUUID(),
      identifier: `otp-password-change:${user.id}`,
      value: hashOtpLoginTicket(ticket),
      expiresAt: new Date(Date.now() + 5 * 60 * 1000),
    },
  })

  const headers = new Headers(request.headers)
  headers.set("x-otp-password-change-ticket", ticket)
  headers.set("x-otp-password-change-user", user.id)
  try {
    if (credentialAccount) {
      await auth.api.changePassword({
        body: {
          currentPassword,
          newPassword,
          revokeOtherSessions: false,
        },
        headers,
      })
    } else {
      await auth.api.setPassword({
        body: { newPassword },
        headers,
      })
    }
    return NextResponse.json({ ok: true })
  } catch (error) {
    if (error instanceof APIError && error.statusCode < 500) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode })
    }
    console.error("Falha ao alterar palavra-passe:", error)
    return NextResponse.json(
      { error: "Não foi possível alterar a palavra-passe." },
      { status: 500 },
    )
  }
}
