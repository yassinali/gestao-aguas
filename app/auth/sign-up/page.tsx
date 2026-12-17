"use client"

import type React from "react"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { Droplet } from "lucide-react"
import { signIn, signUp } from "@/lib/auth-client"
import { isValidEmail, normalizeEmail } from "@/lib/email"
import { isStrongPassword, PASSWORD_POLICY_MESSAGE } from "@/lib/password-policy"
import { GoogleAuthButton } from "@/components/auth/google-auth-button"

function getOnboardingURL(referralCode: string | null) {
  const normalizedReferralCode = referralCode?.trim().toUpperCase()
  return normalizedReferralCode
    ? `/onboarding?ref=${encodeURIComponent(normalizedReferralCode)}`
    : "/onboarding"
}

export default function SignUpPage() {
  const router = useRouter()
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    password: "",
    confirmPassword: "",
  })
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)
  const [otpStage, setOtpStage] = useState(false)
  const [otpSent, setOtpSent] = useState(false)
  const [otp, setOtp] = useState("")
  const [otpSettings, setOtpSettings] = useState<{
    loginOtpRequired: boolean
    registrationOtpRequired: boolean
  } | null>(null)

  useEffect(() => {
    let active = true
    fetch("/api/auth/otp-settings", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || "Não foi possível carregar as opções de autenticação.")
        if (active) setOtpSettings(data)
      })
      .catch((settingsError: Error) => {
        if (active) setError(settingsError.message)
      })

    return () => {
      active = false
    }
  }, [])

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    })
  }

  const requestOtp = async () => {
    const response = await fetch("/api/auth/send-otp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: normalizeEmail(formData.email),
        password: formData.password,
        purpose: "registration",
      }),
    })
    const data = await response.json().catch(() => null)
    if (!response.ok) {
      throw new Error(data?.error || "Não foi possível enviar o código OTP.")
    }

    setOtpSent(true)
    setOtp("")
    setError(null)
    setSuccessMessage("Código enviado. Confirme o seu e-mail para continuar.")
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsLoading(true)
    setError(null)

    try {
      if (!otpSettings) {
        throw new Error("Não foi possível carregar as opções de autenticação.")
      }
      const email = normalizeEmail(formData.email)
      const referralCode = new URLSearchParams(window.location.search).get("ref")
      const onboardingUrl = getOnboardingURL(referralCode)
      const signInUrl = `/auth/sign-in?${new URLSearchParams({
        email,
        callbackURL: onboardingUrl,
      }).toString()}`

      if (otpStage) {
        if (!otpSent) {
          await requestOtp()
          return
        }

        const verificationResponse = await fetch("/api/auth/verify-otp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: normalizeEmail(formData.email),
            otp,
            purpose: "registration",
          }),
        })
        const verificationData = await verificationResponse.json().catch(() => null)
        if (!verificationResponse.ok) {
          throw new Error(verificationData?.error || "Código OTP inválido ou expirado.")
        }

        if (otpSettings?.loginOtpRequired) {
          router.push(signInUrl)
          return
        }

        const signInResult = await signIn.email({
          email: normalizeEmail(formData.email),
          password: formData.password,
          rememberMe: true,
        })
        if (signInResult.error) {
          setOtpSent(false)
          throw new Error(signInResult.error.message || "Não foi possível iniciar sessão.")
        }

        router.push(onboardingUrl)
        return
      }

      if (formData.password !== formData.confirmPassword) {
        throw new Error("As palavras-passe não coincidem.")
      }
      if (!isStrongPassword(formData.password)) {
        throw new Error(PASSWORD_POLICY_MESSAGE)
      }
      if (!isValidEmail(formData.email)) {
        throw new Error("Introduza um endereço de e-mail válido.")
      }

      const result = await signUp.email({
        email: normalizeEmail(formData.email),
        password: formData.password,
        name: formData.name,
      })

      if (result.error) {
        throw new Error(result.error.message || "Não foi possível criar a conta.")
      }

      if (otpSettings.registrationOtpRequired) {
        setOtpStage(true)
        await requestOtp()
      } else if (otpSettings.loginOtpRequired) {
        router.push(signInUrl)
      } else {
        const signInResult = await signIn.email({
          email,
          password: formData.password,
          rememberMe: true,
        })
        if (signInResult.error) {
          router.push(signInUrl)
          return
        }

        router.push(onboardingUrl)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ocorreu um erro. Tente novamente.")
      console.error(err)
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <Card className="border-neutral-200">
      <CardHeader className="space-y-2 text-center pb-8">
        <div className="flex justify-center mb-4">
          <Droplet className="w-8 h-8 text-primary" />
        </div>
        <CardTitle className="text-2xl">Criar conta AquaFlow</CardTitle>
        <CardDescription>Registe-se e configure a sua empresa para começar o teste gratuito de 15 dias.</CardDescription>
      </CardHeader>
      <CardContent>
        {!otpStage && (
          <div className="mb-6 space-y-4">
            <GoogleAuthButton
              callbackURL="/dashboard"
              newUserCallbackURL={getOnboardingURL(
                typeof window === "undefined"
                  ? null
                  : new URLSearchParams(window.location.search).get("ref"),
              )}
            />
            <div className="text-center text-sm text-neutral-medium">
              ou registe-se com e-mail
            </div>
          </div>
        )}
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && <div className="p-3 rounded-lg bg-red-50 text-red-700 text-sm">{error}</div>}
          {successMessage && <div className="p-3 rounded-lg bg-green-50 text-green-700 text-sm">{successMessage}</div>}

          {otpStage ? (
            <>
              <p className="text-sm text-neutral-medium">
                Introduza o código de 6 dígitos enviado para {normalizeEmail(formData.email)}.
              </p>
              {otpSent && (
                <div className="space-y-2">
                  <Label htmlFor="otp">Código OTP</Label>
                  <Input
                    id="otp"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    pattern="[0-9]{6}"
                    value={otp}
                    onChange={(event) => setOtp(event.target.value.replace(/\D/g, ""))}
                    required
                    disabled={isLoading}
                  />
                </div>
              )}
              <Button type="submit" className="w-full" disabled={isLoading}>
                {isLoading
                  ? otpSent ? "A confirmar código..." : "A enviar código..."
                  : otpSent ? "Confirmar código e continuar" : "Enviar código"}
              </Button>
              {otpSent && (
                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  onClick={async () => {
                    setIsLoading(true)
                    setError(null)
                    try {
                      await requestOtp()
                    } catch (err) {
                      setError(err instanceof Error ? err.message : "Não foi possível enviar o código OTP.")
                    } finally {
                      setIsLoading(false)
                    }
                  }}
                  disabled={isLoading}
                >
                  Enviar novo código
                </Button>
              )}
            </>
          ) : (
            <>
              <div className="space-y-2">
                <Label htmlFor="name">Nome completo</Label>
                <Input
                  id="name"
                  name="name"
                  placeholder="O seu nome"
                  value={formData.name}
                  onChange={handleChange}
                  required
                  disabled={isLoading}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="email">E-mail</Label>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  placeholder="seu@email.com"
                  value={formData.email}
                  onChange={handleChange}
                  required
                  disabled={isLoading}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="password">Palavra-passe</Label>
                <Input
                  id="password"
                  name="password"
                  type="password"
                  placeholder="••••••••"
                  value={formData.password}
                  onChange={handleChange}
                  required
                  disabled={isLoading}
                />
                <p className="text-xs text-neutral-medium">{PASSWORD_POLICY_MESSAGE}</p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="confirmPassword">Confirmar palavra-passe</Label>
                <Input
                  id="confirmPassword"
                  name="confirmPassword"
                  type="password"
                  placeholder="••••••••"
                  value={formData.confirmPassword}
                  onChange={handleChange}
                  required
                  disabled={isLoading}
                />
              </div>

              <Button type="submit" className="w-full" disabled={isLoading || !otpSettings}>
                {isLoading ? "A criar conta..." : "Registar"}
              </Button>
            </>
          )}
        </form>

        <div className="mt-6 text-center text-sm">
          <p className="text-neutral-medium">
            Já tem uma conta?{" "}
            <Link href="/auth/sign-in" className="text-primary font-semibold hover:underline">
              Iniciar sessão
            </Link>
          </p>
          <p className="text-neutral-medium">
            <Link href="/" className="text-primary font-semibold hover:underline">
              Pagina inicial
            </Link>
          </p>
        </div>
      </CardContent>
    </Card>
  )
}
