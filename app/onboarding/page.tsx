"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const companyFields = [
  { name: "name", label: "Nome da empresa" },
  { name: "taxId", label: "NUIT" },
  { name: "email", label: "E-mail da empresa", type: "email" },
  { name: "phone", label: "Telefone" },
  { name: "address", label: "Endereço" },
  { name: "city", label: "Cidade" },
  { name: "province", label: "Província" },
] as const;

export default function OnboardingPage() {
  const [values, setValues] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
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
                  required
                  value={values[field.name] ?? ""}
                  onChange={(event) =>
                    setValues((previous) => ({ ...previous, [field.name]: event.target.value }))
                  }
                  disabled={isSaving}
                />
              </div>
            ))}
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
