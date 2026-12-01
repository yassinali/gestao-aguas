import { randomBytes, randomUUID } from "node:crypto"
import { verifyPassword } from "better-auth/crypto"
import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { hashOtpLoginTicket } from "@/lib/auth-otp"
import { getAuthOtpSettings } from "@/lib/auth-otp-settings"
import { normalizeEmail, isValidEmail } from "@/lib/email"
import { prisma } from "@/lib/prisma"

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const email = normalizeEmail(body?.email)
    const password = body?.password
    const purpose = body?.purpose

    if (purpose !== "login" && purpose !== "registration") {
      return NextResponse.json({ error: "Finalidade OTP inválida." }, { status: 400 })
    }

    const settings = await getAuthOtpSettings()
    if (
      (purpose === "login" && !settings.loginOtpRequired) ||
      (purpose === "registration" && !settings.registrationOtpRequired)
    ) {
      return NextResponse.json({ error: "A confirmação OTP está desactivada para esta operação." }, { status: 403 })
    }

    if (!isValidEmail(email) || typeof password !== "string" || !password) {
      return NextResponse.json(
        { error: "E-mail ou palavra-passe inválidos." },
        { status: 400 },
      )
    }

    const now = new Date()
    const attemptIdentifier = `otp-send-attempt:${email}`
    await prisma.verification.deleteMany({
      where: {
        identifier: { startsWith: "otp-send-attempt:" },
        expiresAt: { lte: now },
      },
    })
    const recentAttempts = await prisma.verification.count({
      where: {
        identifier: attemptIdentifier,
        expiresAt: { gt: now },
      },
    })
    if (recentAttempts >= 5) {
      return NextResponse.json(
        { error: "Demasiadas tentativas. Aguarde 15 minutos para tentar novamente." },
        { status: 429 },
      )
    }

    await prisma.verification.create({
      data: {
        id: randomUUID(),
        identifier: attemptIdentifier,
        value: "attempt",
        expiresAt: new Date(now.getTime() + 15 * 60 * 1000),
      },
    })

    const user = await prisma.user.findUnique({
      where: { email },
      select: { id: true, isActive: true },
    })
    const account = user
      ? await prisma.account.findFirst({
          where: { userId: user.id, providerId: "credential" },
          select: { password: true },
        })
      : null

    if (
      !user ||
      !account?.password ||
      !(await verifyPassword({ hash: account.password, password }))
    ) {
      return NextResponse.json(
        { error: "E-mail ou palavra-passe incorrectos." },
        { status: 401 },
      )
    }
    if (!user.isActive) {
      return NextResponse.json(
        { error: "Esta conta está bloqueada. Contacte o administrador da empresa." },
        { status: 403 },
      )
    }

    const ticket = randomBytes(32).toString("base64url")
    const identifier = `otp-send-ticket:${email}`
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
      body: { email, type: "email-verification" },
      headers,
    })

    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error("Falha ao enviar o código OTP:", error)
    return NextResponse.json(
      { error: "Não foi possível enviar o código de verificação." },
      { status: 500 },
    )
  }
}
