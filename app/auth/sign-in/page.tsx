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
import { signIn } from "@/lib/auth-client"
import { GoogleAuthButton } from "@/components/auth/google-auth-button"

export default function SignInPage() {
  const router = useRouter()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [otp, setOtp] = useState("")
  const [otpSent, setOtpSent] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [loginOtpRequired, setLoginOtpRequired] = useState(true)
  const [otpSettingsLoaded, setOtpSettingsLoaded] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const getCallbackURL = () => {
    if (typeof window === "undefined") return "/dashboard"

    const callbackURL = new URLSearchParams(window.location.search).get("callbackURL")
    if (!callbackURL?.startsWith("/") || callbackURL.startsWith("//")) return "/dashboard"

    const callback = new URL(callbackURL, window.location.origin)
    const isSupportDestination =
      callback.pathname === "/dashboard/tickets" ||
      callback.pathname.startsWith("/dashboard/tickets/") ||
      callback.pathname === "/dashboard/ticket-management" ||
      callback.pathname.startsWith("/dashboard/ticket-management/")

    if (callback.origin !== window.location.origin || isSupportDestination) {
      return "/dashboard"
    }

    return `${callback.pathname}${callback.search}${callback.hash}`
  }

  useEffect(() => {
    let active = true
    fetch("/api/auth/otp-settings", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || "Não foi possível carregar as opções de autenticação.")
        if (active) {
          setLoginOtpRequired(data.loginOtpRequired)
          setOtpSettingsLoaded(true)
        }
      })
      .catch((settingsError: Error) => {
        if (active) setError(settingsError.message)
      })

    const registeredEmail = new URLSearchParams(window.location.search).get("email")
    if (registeredEmail) setEmail(registeredEmail)

    return () => {
      active = false
    }
  }, [])

  const requestOtp = async () => {
    const response = await fetch("/api/auth/send-otp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, purpose: "login" }),
    })
    const data = await response.json().catch(() => null)
    if (!response.ok) {
      throw new Error(data?.error || "Não foi possível enviar o código OTP.")
    }

    setOtpSent(true)
    setOtp("")
    setError(null)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsLoading(true)
    setError(null)

    try {
      if (loginOtpRequired && !otpSent) {
        await requestOtp()
        return
      }

      if (loginOtpRequired) {
        const verificationResponse = await fetch("/api/auth/verify-otp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, otp, purpose: "login" }),
        })
        const verificationData = await verificationResponse.json().catch(() => null)
        if (!verificationResponse.ok) {
          throw new Error(verificationData?.error || "Código OTP inválido ou expirado.")
        }
      }

      const result = await signIn.email({
        email,
        password,
        rememberMe: true,
      })

      if (result.error) {
        setOtpSent(false)
        setError(result.error.message || "Falha no início de sessão")
      } else {
        router.push(getCallbackURL())
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ocorreu um erro. Por favor, tente novamente.")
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
        <CardTitle className="text-2xl">AquaFlow</CardTitle>
        <CardDescription>Inicie sessão na sua conta</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && <div className="p-3 rounded-lg bg-red-50 text-red-700 text-sm">{error}</div>}

          <GoogleAuthButton callbackURL={getCallbackURL()} />
          <div className="relative py-1 text-center text-sm text-neutral-medium">
            <span className="bg-white px-2">ou continue com e-mail</span>
          </div>

          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              placeholder="seu@email.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              disabled={isLoading || otpSent}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="password">Palavra-passe</Label>
            <Input
              id="password"
              type="password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              disabled={isLoading || otpSent}
            />
            <Link
              href="/auth/forgot-password"
              className="block text-right text-sm text-primary hover:underline"
            >
              Esqueceu a palavra-passe?
            </Link>
          </div>

          {otpSent && (
            <div className="space-y-2">
              <Label htmlFor="otp">Código OTP enviado para o seu e-mail</Label>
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
              <button
                type="button"
                className="text-sm text-primary hover:underline"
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
              </button>
            </div>
          )}

          <Button type="submit" className="w-full cursor-pointer" disabled={isLoading || !otpSettingsLoaded}>
            {isLoading
              ? otpSent ? "A confirmar código..." : "A verificar palavra-passe..."
              : !otpSettingsLoaded ? "A carregar..."
                : otpSent ? "Confirmar código e iniciar sessão" : "Continuar"}
          </Button>
        </form>
        <div className="mt-6 text-center text-sm">
          <p className="text-neutral-medium">
            Já tem uma conta?{" "}
            <Link href="/auth/sign-up" className="text-primary font-semibold hover:underline">
              Criar conta
            </Link>
          </p>
          <p className="text-neutral-medium">
            <Link href="/" className="text-primary font-semibold hover:underline">
              Pagina inicial
            </Link>
          </p>
        </div>

        <div className="mt-6 text-center text-sm">
        
        </div>
      </CardContent>
    </Card>
  )
}
