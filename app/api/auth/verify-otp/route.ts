import { randomBytes, randomUUID } from "node:crypto"
import { NextResponse } from "next/server"
import { APIError } from "better-auth/api"
import { auth } from "@/lib/auth"
import { hashOtpLoginTicket, OTP_LOGIN_COOKIE } from "@/lib/auth-otp"
import { getAuthOtpSettings } from "@/lib/auth-otp-settings"
import { normalizeEmail, isValidEmail } from "@/lib/email"
import { prisma } from "@/lib/prisma"

export async function POST(request: Request) {
  let email: string
  let otp: string
  let purpose: "login" | "registration"

  try {
    const body = await request.json()
    email = normalizeEmail(body?.email)
    otp = typeof body?.otp === "string" ? body.otp.trim() : ""
    purpose = body?.purpose
  } catch {
    return NextResponse.json(
      { error: "E-mail e código OTP são obrigatórios." },
      { status: 400 },
    )
  }

  if (
    !isValidEmail(email) ||
    !/^\d{6}$/.test(otp) ||
    (purpose !== "login" && purpose !== "registration")
  ) {
    return NextResponse.json(
      { error: "E-mail ou código OTP inválidos." },
      { status: 400 },
    )
  }

  try {
    const settings = await getAuthOtpSettings()
    if (
      (purpose === "login" && !settings.loginOtpRequired) ||
      (purpose === "registration" && !settings.registrationOtpRequired)
    ) {
      return NextResponse.json(
        { error: "A confirmação OTP está desactivada para esta operação." },
        { status: 403 },
      )
    }
  } catch (error) {
    console.error("Falha ao carregar as configurações OTP:", error)
    return NextResponse.json(
      { error: "Não foi possível confirmar o código OTP." },
      { status: 500 },
    )
  }

  if (purpose === "registration") {
    return NextResponse.json({ ok: true })
  }

  try {
    await auth.api.verifyEmailOTP({
      body: { email, otp },
      headers: request.headers,
    })
  } catch (error) {
    if (!(error instanceof APIError) || error.statusCode >= 500) {
      console.error("Falha ao confirmar o código OTP:", error)
    }
    return NextResponse.json(
      {
        error:
          error instanceof APIError && error.statusCode < 500
            ? error.message
            : "Não foi possível confirmar o código OTP.",
      },
      { status: error instanceof APIError ? error.statusCode : 500 },
    )
  }

  try {
    const ticket = randomBytes(32).toString("base64url")
    const identifier = `otp-login-ticket:${email}`

    await prisma.verification.deleteMany({ where: { identifier } })
    await prisma.verification.create({
      data: {
        id: randomUUID(),
        identifier,
        value: hashOtpLoginTicket(ticket),
        expiresAt: new Date(Date.now() + 5 * 60 * 1000),
      },
    })

    const response = NextResponse.json({ ok: true })
    response.cookies.set(OTP_LOGIN_COOKIE, ticket, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      path: "/api/auth/sign-in/email",
      maxAge: 5 * 60,
    })
    return response
  } catch (error) {
    console.error("Falha ao preparar o início de sessão após OTP:", error)
    return NextResponse.json(
      { error: "Não foi possível concluir a confirmação do e-mail." },
      { status: 500 },
    )
  }
}
