"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";

type Settings = {
  loginOtpRequired: boolean;
  registrationOtpRequired: boolean;
};

export default function AuthSettingsPage() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/auth/otp-settings", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Não foi possível carregar as opções.");
        if (active) setSettings(result);
      })
      .catch((loadError: Error) => {
        if (active) setError(loadError.message);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function saveSettings() {
    if (!settings) return;
    setError("");
    setNotice("");
    setIsSaving(true);
    try {
      const response = await fetch("/api/auth/otp-settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível guardar as opções.");
      setSettings(result);
      setNotice("Configurações guardadas.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Não foi possível guardar as opções.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-4 sm:p-8">
      <div>
        <h1 className="text-2xl font-bold">Segurança e OTP</h1>
        <p className="mt-1 text-sm text-neutral-medium">
          Controle os e-mails de verificação enviados durante a autenticação de todas as contas.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Verificação por e-mail</CardTitle>
          <CardDescription>
            As opções são independentes e aplicam-se globalmente a todos os utilizadores.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {isLoading ? (
            <p>A carregar configurações...</p>
          ) : settings ? (
            <>
              <div className="flex items-start gap-3">
                <Checkbox
                  id="registration-otp"
                  className="cursor-pointer"
                  checked={settings.registrationOtpRequired}
                  onCheckedChange={(checked) =>
                    setSettings({ ...settings, registrationOtpRequired: checked === true })
                  }
                  disabled={isSaving}
                />
                <div className="space-y-1">
                  <Label htmlFor="registration-otp">Exigir OTP no registo</Label>
                  <p className="text-sm text-neutral-medium">
                    Envia um código por e-mail para confirmar cada nova conta.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <Checkbox
                  id="login-otp"
                  className="cursor-pointer"
                  checked={settings.loginOtpRequired}
                  onCheckedChange={(checked) =>
                    setSettings({ ...settings, loginOtpRequired: checked === true })
                  }
                  disabled={isSaving}
                />
                <div className="space-y-1">
                  <Label htmlFor="login-otp">Exigir OTP no início de sessão</Label>
                  <p className="text-sm text-neutral-medium">
                    Envia um código por e-mail depois da validação da palavra-passe.
                  </p>
                </div>
              </div>

              <Button onClick={saveSettings} disabled={isSaving} className="cursor-pointer">
                {isSaving ? "A guardar..." : "Guardar configurações"}
              </Button>
            </>
          ) : null}
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          {notice && <p role="status" className="text-sm text-green-700">{notice}</p>}
        </CardContent>
      </Card>
    </div>
  );
}
