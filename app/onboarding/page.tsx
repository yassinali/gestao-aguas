"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  MOZAMBIQUE_PHONE_ERROR,
  MOZAMBIQUE_TAX_ID_ERROR,
  isValidMozambiquePhone,
  isValidMozambiqueTaxId,
} from "@/lib/mozambique-contact";

const companyFields = [
  { name: "name", label: "Nome da empresa" },
  { name: "taxId", label: "NUIT" },
  { name: "email", label: "E-mail da empresa", type: "email" },
  { name: "phone", label: "Telefone", type: "tel" },
  { name: "address", label: "Endereço" },
  { name: "city", label: "Cidade" },
  { name: "province", label: "Província" },
] as const;

export default function OnboardingPage() {
  const [values, setValues] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    const referralCode = new URLSearchParams(window.location.search)
      .get("ref")
      ?.trim()
      .toUpperCase()
      .slice(0, 21);

    if (referralCode) {
      setValues((previous) => ({ ...previous, referralCode }));
    }
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (!isValidMozambiqueTaxId(values.taxId)) {
      setError(MOZAMBIQUE_TAX_ID_ERROR);
      return;
    }
    if (!isValidMozambiquePhone(values.phone)) {
      setError(MOZAMBIQUE_PHONE_ERROR);
      return;
    }

    setIsSaving(true);

    try {
      const response = await fetch("/api/onboarding/company", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const result = await response.json();

      if (!response.ok) {
        setError(result.error || "Não foi possível registar a empresa.");
        return;
      }

      window.location.assign("/dashboard");
    } catch (submitError) {
      console.error("Erro ao enviar dados do onboarding:", submitError);
      setError("Ocorreu um erro. Tente novamente.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <main className="min-h-screen bg-neutral-light px-4 py-10">
      <Card className="mx-auto max-w-2xl">
        <CardHeader>
          <CardTitle>Registe a sua empresa</CardTitle>
          <CardDescription>
            Preencha os dados para configurar a sua conta. O teste gratuito de 15 dias começa no registo.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="grid gap-5 sm:grid-cols-2">
            {companyFields.map((field) => (
              <div key={field.name} className="space-y-2">
                <Label htmlFor={field.name}>{field.label} *</Label>
                <Input
                  id={field.name}
                  name={field.name}
                  type={"type" in field ? field.type : "text"}
                  inputMode={field.name === "taxId" ? "numeric" : field.name === "phone" ? "tel" : undefined}
                  required
                  value={values[field.name] ?? ""}
                  placeholder={
                    field.name === "taxId"
                      ? "401337881"
                      : field.name === "phone"
                        ? "+258 84 176 5234"
                        : undefined
                  }
                  onChange={(event) =>
                    setValues((previous) => ({ ...previous, [field.name]: event.target.value }))
                  }
                  disabled={isSaving}
                />
              </div>
            ))}
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="referralCode">Código de referência (opcional)</Label>
              <Input
                id="referralCode"
                name="referralCode"
                placeholder="Ex.: AGUA-..."
                value={values.referralCode ?? ""}
                onChange={(event) =>
                  setValues((previous) => ({ ...previous, referralCode: event.target.value }))
                }
                disabled={isSaving}
              />
              <p className="text-sm text-neutral-medium">
                A empresa que partilhou o código só recebe desconto quando o seu primeiro plano pago for confirmado.
              </p>
            </div>
            {error && <p role="alert" className="text-sm text-red-700 sm:col-span-2">{error}</p>}
            <Button type="submit" className="sm:col-span-2" disabled={isSaving}>
              {isSaving ? "A guardar..." : "Concluir registo"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
