"use client"

import type React from "react"
import { useEffect, useState } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { authClient } from "@/lib/auth-client"
import {
  isStrongPassword,
  PASSWORD_POLICY_MESSAGE,
} from "@/lib/password-policy"

export default function ResetPasswordPage() {
  const [token, setToken] = useState("")
  const [password, setPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isReset, setIsReset] = useState(false)

  useEffect(() => {
    setToken(new URLSearchParams(window.location.search).get("token") ?? "")
  }, [])

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setError(null)

    if (!token) {
      setError("O link de redefinição é inválido ou expirou. Solicite um novo.")
      return
    }
    if (!isStrongPassword(password)) {
      setError(PASSWORD_POLICY_MESSAGE)
      return
    }
    if (password !== confirmPassword) {
      setError("As palavras-passe não coincidem.")
      return
    }

    setIsLoading(true)
    try {
      const result = await authClient.resetPassword({ newPassword: password, token })
      if (result.error) {
        throw new Error(result.error.message || "Não foi possível redefinir a palavra-passe.")
      }
      setIsReset(true)
    } catch (resetError) {
      setError(
        resetError instanceof Error
          ? resetError.message
          : "Não foi possível redefinir a palavra-passe.",
      )
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <Card className="border-neutral-200">
      <CardHeader className="space-y-2 text-center">
        <CardTitle>Redefinir palavra-passe</CardTitle>
        <CardDescription>
          {isReset
            ? "A palavra-passe foi alterada."
            : "Escolha uma palavra-passe segura para a sua conta."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {isReset ? (
          <Button asChild className="w-full">
            <Link href="/auth/sign-in">Iniciar sessão</Link>
          </Button>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>}
            <div className="space-y-2">
              <Label htmlFor="password">Nova palavra-passe</Label>
              <Input
                id="password"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
                disabled={isLoading}
              />
              <p className="text-xs text-neutral-medium">{PASSWORD_POLICY_MESSAGE}</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirmPassword">Confirmar palavra-passe</Label>
              <Input
                id="confirmPassword"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                required
                disabled={isLoading}
              />
            </div>
            <Button type="submit" className="w-full" disabled={isLoading || !token}>
              {isLoading ? "A guardar..." : "Guardar nova palavra-passe"}
            </Button>
            {!token && (
              <p className="text-center text-sm text-destructive">
                Link inválido ou expirado.{" "}
                <Link href="/auth/forgot-password" className="underline">
                  Solicite outro
                </Link>
                .
              </p>
            )}
          </form>
        )}
      </CardContent>
    </Card>
  )
}
