"use client"

import { useEffect, useState } from "react"
import { KeyRound, Loader2, Mail, ShieldCheck } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useSessionData } from "@/lib/hooks/useSessionData"
import { isStrongPassword, PASSWORD_POLICY_MESSAGE } from "@/lib/password-policy"

export default function ProfilePage() {
  const { data: session } = useSessionData()
  const [linkedProviders, setLinkedProviders] = useState<string[]>([])
  const [hasPassword, setHasPassword] = useState(false)
  const [isLoadingProfile, setIsLoadingProfile] = useState(true)
  const [otpSent, setOtpSent] = useState(false)
  const [otp, setOtp] = useState("")
  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [isSendingOtp, setIsSendingOtp] = useState(false)
  const [isChangingPassword, setIsChangingPassword] = useState(false)

  useEffect(() => {
    let active = true
    fetch("/api/auth/profile", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json()
        if (!response.ok) throw new Error(result.error || "Não foi possível carregar o perfil.")
        if (active) {
          setLinkedProviders(result.providers)
          setHasPassword(result.hasPassword)
        }
      })
      .catch((error: unknown) => {
        if (active) {
          toast.error(error instanceof Error ? error.message : "Não foi possível carregar o perfil.")
        }
      })
      .finally(() => {
        if (active) setIsLoadingProfile(false)
      })

    return () => {
      active = false
    }
  }, [])

  const sendOtp = async () => {
    setIsSendingOtp(true)
    try {
      const response = await fetch("/api/auth/profile-password/send-otp", {
        method: "POST",
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || "Não foi possível enviar o código.")
      setOtpSent(true)
      toast.success("Enviámos um código OTP para o seu e-mail.")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível enviar o código.")
    } finally {
      setIsSendingOtp(false)
    }
  }

  const changePassword = async () => {
    if (!/^\d{6}$/.test(otp.trim())) {
      toast.error("Introduza o código OTP de seis dígitos.")
      return
    }
    if (!isStrongPassword(newPassword)) {
      toast.error(PASSWORD_POLICY_MESSAGE)
      return
    }
    if (newPassword !== confirmPassword) {
      toast.error("As palavras-passe não coincidem.")
      return
    }

    setIsChangingPassword(true)
    try {
      const response = await fetch("/api/auth/profile-password/change", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ otp, currentPassword, newPassword }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || "Não foi possível alterar a palavra-passe.")

      setOtp("")
      setCurrentPassword("")
      setNewPassword("")
      setConfirmPassword("")
      setOtpSent(false)
      if (!hasPassword) setHasPassword(true)
      toast.success(hasPassword ? "Palavra-passe alterada com sucesso." : "Palavra-passe adicionada à conta.")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível alterar a palavra-passe.")
    } finally {
      setIsChangingPassword(false)
    }
  }

  return (
    <div className="p-8 space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-neutral-dark">Perfil do utilizador</h1>
        <p className="mt-2 text-neutral-medium">Consulte os dados da conta e altere a palavra-passe.</p>
      </div>

      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle>Dados da conta</CardTitle>
          <CardDescription>O endereço de e-mail é permanente e não pode ser alterado.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="profile-name">Nome</Label>
            <Input id="profile-name" value={session?.user.name ?? ""} readOnly />
          </div>
          <div className="space-y-2">
            <Label htmlFor="profile-email">E-mail</Label>
            <div className="relative">
              <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-medium" />
              <Input
                id="profile-email"
                className="pl-9"
                type="email"
                value={session?.user.email ?? ""}
                readOnly
                disabled
                title="O e-mail da conta não pode ser alterado."
              />
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5" />
            Métodos de autenticação
          </CardTitle>
          <CardDescription>
            Consulte os métodos associados à sua conta AquaFlow.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoadingProfile ? (
            <p className="text-sm text-neutral-medium">A carregar métodos de autenticação...</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {linkedProviders.includes("google") && (
                <li className="flex items-center gap-2">
                  <span className="font-medium">Google</span>
                  <span className="text-neutral-medium">Vinculado</span>
                </li>
              )}
              {hasPassword && (
                <li className="flex items-center gap-2">
                  <span className="font-medium">E-mail e palavra-passe</span>
                  <span className="text-neutral-medium">Activo</span>
                </li>
              )}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <KeyRound className="h-5 w-5" />
            Alterar palavra-passe
          </CardTitle>
          <CardDescription>
            Enviamos um código OTP para o seu e-mail antes de {hasPassword ? "alterar" : "definir"} a palavra-passe.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {isLoadingProfile ? (
            <p className="text-sm text-neutral-medium">A carregar os dados da conta...</p>
          ) : !otpSent ? (
            <Button onClick={() => void sendOtp()} disabled={isSendingOtp}>
              {isSendingOtp && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Enviar código OTP
            </Button>
          ) : (
            <>
              <p className="text-sm text-neutral-medium">
                Código enviado para {session?.user.email}. Verifique também a pasta de spam.
              </p>
              <div className="space-y-2">
                <Label htmlFor="password-otp">Código OTP</Label>
                <Input
                  id="password-otp"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={otp}
                  onChange={(event) => setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="000000"
                />
              </div>
              {hasPassword ? (
                <div className="space-y-2">
                  <Label htmlFor="current-password">Palavra-passe actual</Label>
                  <Input
                    id="current-password"
                    type="password"
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(event) => setCurrentPassword(event.target.value)}
                  />
                </div>
              ) : (
                <p className="text-sm text-neutral-medium">
                  {linkedProviders.includes("google")
                    ? "Esta conta usa Google e ainda não tem palavra-passe. Confirme o código OTP para definir uma."
                    : "Esta conta ainda não tem palavra-passe. Confirme o código OTP para definir uma."}
                </p>
              )}
              <div className="space-y-2">
                <Label htmlFor="new-password">Nova palavra-passe</Label>
                <Input
                  id="new-password"
                  type="password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                />
                <p className="text-xs text-neutral-medium">{PASSWORD_POLICY_MESSAGE}</p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="confirm-password">Confirmar nova palavra-passe</Label>
                <Input
                  id="confirm-password"
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => void changePassword()} disabled={isChangingPassword}>
                  {isChangingPassword && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Confirmar e alterar
                </Button>
                <Button variant="outline" onClick={() => void sendOtp()} disabled={isSendingOtp}>
                  Reenviar código
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
