import { betterAuth } from "better-auth"
import { prismaAdapter } from "better-auth/adapters/prisma"
import { emailOTP } from "better-auth/plugins"
import { APIError, createAuthMiddleware } from "better-auth/api"
import type { BetterAuthPlugin } from "better-auth/types"
import { randomBytes, randomUUID } from "node:crypto"
import { prisma } from "@/lib/prisma"
import { sendOtpEmail, sendPasswordResetEmail, sendWelcomeEmail } from "@/lib/mail"
import { hashOtpLoginTicket, OTP_LOGIN_COOKIE } from "@/lib/auth-otp"
import { getAuthOtpSettings } from "@/lib/auth-otp-settings"
import { isStrongPassword, PASSWORD_POLICY_MESSAGE } from "@/lib/password-policy"

function readOtpLoginTicket(headers: Headers | undefined) {
  const cookie = headers?.get("cookie")
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${OTP_LOGIN_COOKIE}=`))

  return cookie?.slice(`${OTP_LOGIN_COOKIE}=`.length) ?? null
}

async function consumeInternalTicket(
  headers: Headers | undefined,
  headerName: string,
  identifier: string,
) {
  const ticket = headers?.get(headerName)
  if (!ticket) return false

  const consumed = await prisma.verification.deleteMany({
    where: {
      identifier,
      value: hashOtpLoginTicket(ticket),
      expiresAt: { gt: new Date() },
    },
  })

  return consumed.count === 1
}

const otpLoginGuard: BetterAuthPlugin = {
  id: "otp-login-guard",
  hooks: {
    before: [
      {
        matcher: (context) =>
          context.path === "/sign-in/email" ||
          context.path === "/sign-in/email-otp" ||
          context.path === "/forget-password/email-otp" ||
          context.path === "/sign-up/email" ||
          context.path === "/reset-password" ||
          context.path === "/change-password" ||
          context.path === "/set-password" ||
          context.path === "/change-email" ||
          context.path === "/update-user" ||
          (context.path?.startsWith("/email-otp/") === true &&
            context.path !== "/email-otp/verify-email"),
        handler: createAuthMiddleware(async (context) => {
          if (context.path === "/sign-up/email" || context.path === "/reset-password") {
            const password =
              context.path === "/sign-up/email"
                ? context.body.password
                : context.body.newPassword
            if (typeof password !== "string" || !isStrongPassword(password)) {
              throw new APIError("BAD_REQUEST", {
                message: PASSWORD_POLICY_MESSAGE,
              })
            }
            return
          }

          if (context.path === "/change-password" || context.path === "/set-password") {
            const password = context.body.newPassword
            if (typeof password !== "string" || !isStrongPassword(password)) {
              throw new APIError("BAD_REQUEST", {
                message: PASSWORD_POLICY_MESSAGE,
              })
            }

            const userId = context.headers?.get("x-otp-password-change-user")
            const authorized =
              userId &&
              (await consumeInternalTicket(
                context.headers,
                "x-otp-password-change-ticket",
                `otp-password-change:${userId}`,
              ))
            if (!authorized) {
              throw new APIError("FORBIDDEN", {
                message: "Confirme o código OTP enviado para o seu e-mail antes de alterar a palavra-passe.",
              })
            }
            return
          }

          if (
            context.path === "/change-email" ||
            (context.path === "/update-user" && context.body.email !== undefined)
          ) {
            throw new APIError("FORBIDDEN", {
              message: "O endereço de e-mail da conta não pode ser alterado.",
            })
          }

          if (context.path === "/email-otp/send-verification-otp") {
            const email =
              typeof context.body.email === "string"
                ? context.body.email.trim().toLowerCase()
                : ""
            const authorized = await consumeInternalTicket(
              context.headers,
              "x-otp-send-ticket",
              `otp-send-ticket:${email}`,
            )
            if (!email || !authorized) {
              throw new APIError("FORBIDDEN", {
                message: "Valide a palavra-passe antes de solicitar um código OTP.",
              })
            }
            return
          }

          if (context.path !== "/sign-in/email") {
            throw new APIError("FORBIDDEN", {
              message: "Este método de autenticação não está disponível.",
            })
          }

          const email =
            typeof context.body.email === "string"
              ? context.body.email.trim().toLowerCase()
              : ""
          const user = email
            ? await prisma.user.findUnique({
                where: { email },
                select: { id: true, isActive: true },
              })
            : null
          if (!user?.isActive) {
            throw new APIError("FORBIDDEN", {
              message: "Esta conta está bloqueada. Contacte o administrador da empresa.",
            })
          }

          const settings = await getAuthOtpSettings()
          if (!settings.loginOtpRequired) return

          const ticket = readOtpLoginTicket(context.headers)
          if (!email || !ticket) {
            throw new APIError("FORBIDDEN", {
              message: "Confirme o código enviado por e-mail antes de iniciar sessão.",
            })
          }

          const ticketValue = hashOtpLoginTicket(ticket)
          const consumedTicket = await prisma.verification.deleteMany({
            where: {
              identifier: `otp-login-ticket:${email}`,
              value: ticketValue,
              expiresAt: { gt: new Date() },
            },
          })

          if (consumedTicket.count !== 1) {
            throw new APIError("FORBIDDEN", {
              message: "O código de confirmação expirou. Solicite um novo código.",
            })
          }
        }),
      },
    ],
  },
}

const authOrigins = [
  "https://aquaflowmz.space",
  "https://gestao-aguas.vercel.app",
  "https://www.aquaflowmz.space",
]

function createAuth(baseURL?: string) {
  return betterAuth({
  database: prismaAdapter(prisma, {} as any),
  socialProviders:
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
      ? {
          google: {
            clientId: process.env.GOOGLE_CLIENT_ID,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET,
          },
        }
      : {},
  account: {
    accountLinking: {
      enabled: true,
      disableImplicitLinking: false,
    },
  },
  databaseHooks: {
    user: {
      create: {
        before: async (user) => {
          const settings = await getAuthOtpSettings()
          return {
            data: settings.registrationOtpRequired
              ? {
                  ...user,
                  marketingEmailOptIn: true,
                  marketingEmailOptInAt: new Date(),
                }
              : {
                  ...user,
                  emailVerified: true,
                  marketingEmailOptIn: true,
                  marketingEmailOptInAt: new Date(),
                },
          }
        },
        after: async (user) => {
          try {
            const claimed = await prisma.user.updateMany({
              where: {
                id: user.id,
                welcomeEmailSentAt: null,
              },
              data: {
                welcomeEmailSentAt: new Date(),
              },
            })
            if (claimed.count !== 1) return

            await sendWelcomeEmail({
              to: user.email,
              recipientName: user.name || "Cliente",
              userId: user.id,
            })
          } catch (error) {
            await prisma.user.updateMany({
              where: {
                id: user.id,
                welcomeEmailSentAt: { not: null },
              },
              data: {
                welcomeEmailSentAt: null,
              },
            }).catch(() => undefined)
            console.error("Falha ao enviar o e-mail de boas-vindas:", error)
          }
        },
      },
    },
    session: {
      create: {
        before: async (session) => {
          const user = await prisma.user.findUnique({
            where: { id: session.userId },
            select: { isActive: true },
          })
          if (!user?.isActive) {
            throw new APIError("FORBIDDEN", {
              message: "Esta conta está bloqueada. Contacte o administrador da empresa.",
            })
          }
        },
      },
    },
  },
  emailAndPassword: {
    enabled: true,
    autoSignIn: false,
    requireEmailVerification: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
    resetPasswordTokenExpiresIn: 60 * 60,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      await sendPasswordResetEmail({
        to: user.email,
        customerName: user.name,
        resetUrl: url,
      })
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 7,
    updateAge: 60 * 60 * 24,
  },
  emailVerification: {
    sendOnSignUp: false,
  },
  appName: "Water Utility Management",
  baseURL: baseURL || process.env.NEXT_PUBLIC_BETTER_AUTH_URL || "https://www.aquaflowmz.space",
  trustedOrigins: authOrigins,
  secret: process.env.BETTER_AUTH_SECRET || "your-secret-key",
  plugins: [
    emailOTP({
      expiresIn: 600,
      allowedAttempts: 3,
      storeOTP: "hashed",
      sendVerificationOTP: async ({ email, otp }) => {
        const user = await prisma.user.findUnique({
          where: { email: email.toLowerCase() },
          select: { name: true },
        })
        await sendOtpEmail({
          to: email,
          customerName: user?.name ?? "Cliente",
          code: otp,
          expiresInMinutes: 10,
        })
      },
    }),
    otpLoginGuard,
  ],
  user: {
    additionalFields: {
      role: {
        type: "string",
        defaultValue: "CLIENT",
      },
      isActive: {
        type: "boolean",
        defaultValue: true,
        input: false,
      },
      companyId: {
        type: "string",
      },
    },
  },
  })
}

export const auth = createAuth()

const authInstances = new Map<string, typeof auth>()

export function getAuthForRequest(request: Request) {
  const origin = new URL(request.url).origin
  if (!authOrigins.includes(origin)) return auth

  let originAuth = authInstances.get(origin)
  if (!originAuth) {
    originAuth = createAuth(origin)
    authInstances.set(origin, originAuth)
  }

  return originAuth
}

export type Session = typeof auth.$Infer.Session
