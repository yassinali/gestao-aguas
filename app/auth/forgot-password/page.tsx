"use client"

import type React from "react"
import { useState } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { authClient } from "@/lib/auth-client"
import { normalizeEmail } from "@/lib/email"

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("")
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [emailSent, setEmailSent] = useState(false)

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setIsLoading(true)
    setError(null)

    try {
      const result = await authClient.requestPasswordReset({
        email: normalizeEmail(email),
        redirectTo: `${window.location.origin}/auth/reset-password`,
      })

      if (result.error) {
        throw new Error(result.error.message || "Não foi possível enviar o link.")
      }

      setEmailSent(true)
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Não foi possível enviar o link de redefinição.",
      )
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <Card className="border-neutral-200">
      <CardHeader className="space-y-2 text-center">
        <CardTitle>Esqueceu a palavra-passe?</CardTitle>
        <CardDescription>
          Indique o e-mail da conta para receber um link de redefinição.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {emailSent ? (
          <div className="space-y-4 text-center">
            <p className="text-sm text-neutral-medium">
              Se existir uma conta para esse e-mail, receberá uma mensagem com instruções para redefinir a palavra-passe.
            </p>
            <Button asChild className="w-full">
              <Link href="/auth/sign-in">Voltar ao início de sessão</Link>
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>}
            <div className="space-y-2">
              <Label htmlFor="email">E-mail</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
                disabled={isLoading}
              />
            </div>
            <Button type="submit" className="w-full" disabled={isLoading}>
              {isLoading ? "A enviar..." : "Enviar link de redefinição"}
            </Button>
            <p className="text-center text-sm">
              <Link href="/auth/sign-in" className="text-primary hover:underline">
                Voltar ao início de sessão
              </Link>
            </p>
          </form>
        )}
      </CardContent>
    </Card>
  )
}
