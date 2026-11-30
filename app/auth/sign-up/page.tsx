"use client"

import type React from "react"

import { useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { Droplet } from "lucide-react"
import { signUp } from "@/lib/auth-client"
import { isValidEmail, normalizeEmail } from "@/lib/email"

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

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    })
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsLoading(true)
    setError(null)
    setSuccessMessage(null)

    if (formData.password !== formData.confirmPassword) {
      setError("As palavras-passe não coincidem.")
      setIsLoading(false)
      return
    }
    if (!isValidEmail(formData.email)) {
      setError("Introduza um endereço de e-mail válido.")
      setIsLoading(false)
      return
    }

    try {
      const result = await signUp.email({
        email: normalizeEmail(formData.email),
        password: formData.password,
        name: formData.name,
      })

      if (result.error) {
        setError(result.error.message || "Não foi possível criar a conta.")
      } else {
        setSuccessMessage("Conta criada! Vamos configurar os dados da sua empresa...")
        const referralCode = new URLSearchParams(window.location.search).get("ref")?.trim().toUpperCase()
        const onboardingUrl = referralCode
          ? `/onboarding?ref=${encodeURIComponent(referralCode)}`
          : "/onboarding"
        router.push(onboardingUrl)
      }
    } catch (err) {
      setError("Ocorreu um erro. Tente novamente.")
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
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && <div className="p-3 rounded-lg bg-red-50 text-red-700 text-sm">{error}</div>}
          {successMessage && <div className="p-3 rounded-lg bg-green-50 text-green-700 text-sm">{successMessage}</div>}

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

          <Button type="submit" className="w-full" disabled={isLoading || !!successMessage}>
            {isLoading ? "A criar conta..." : "Registar"}
          </Button>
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
