"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type Company = {
  id: string;
  name: string;
  email: string;
  phone: string;
  createdAt: string;
  planExpiresAt: string | null;
  active: boolean;
};

export default function CompaniesPage() {
  const [companies, setCompanies] = useState<Company[] | null>(null);
  const [planDurationDays, setPlanDurationDays] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [savingCompanyId, setSavingCompanyId] = useState<string | null>(null);

  const loadCompanies = useCallback(async () => {
    const response = await fetch("/api/super-admin/companies");
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Não foi possível carregar as empresas.");
    setCompanies(result.companies);
    setPlanDurationDays(result.planDurationDays);
  }, []);

  useEffect(() => {
    loadCompanies().catch((loadError: Error) => setError(loadError.message));
  }, [loadCompanies]);

  async function confirmPayment(company: Company) {
    setError("");
    setSavingCompanyId(company.id);
    try {
      const response = await fetch("/api/super-admin/companies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ companyId: company.id }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível activar o plano.");
      setCompanies((currentCompanies) =>
        currentCompanies?.map((currentCompany) =>
          currentCompany.id === company.id
            ? { ...currentCompany, active: true, planExpiresAt: result.company.paidUntil }
            : currentCompany,
        ) ?? null,
      );
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Não foi possível activar o plano.");
    } finally {
      setSavingCompanyId(null);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-8">
      <div>
        <h1 className="text-3xl font-bold text-neutral-dark">Empresas e planos</h1>
        <p className="mt-2 text-neutral-medium">
          Consulte todas as empresas registadas e active ou renove o plano após confirmar o pagamento.
        </p>
      </div>

      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {!companies && !error && <p>A carregar as empresas...</p>}
      {companies?.length === 0 && (
        <Card>
          <CardContent className="py-6 text-neutral-medium">Ainda não existem empresas registadas.</CardContent>
        </Card>
      )}
      {companies && companies.length > 0 && (
        <div className="space-y-4">
          <p className="text-sm text-neutral-medium">{companies.length} empresa(s) registada(s)</p>
          {companies.map((company) => (
            <Card key={company.id}>
              <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <CardTitle>{company.name}</CardTitle>
                  <CardDescription className="mt-1">
                    Registada em {new Date(company.createdAt).toLocaleDateString("pt-MZ")}
                  </CardDescription>
                </div>
                <span
                  className={`w-fit rounded-full px-3 py-1 text-xs font-semibold ${
                    company.active ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-800"
                  }`}
                >
                  {company.active ? "Plano activo" : "Plano expirado"}
                </span>
              </CardHeader>
              <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div className="space-y-1 text-sm text-neutral-medium">
                  <p>{company.email} · {company.phone}</p>
                  <p>
                    {company.planExpiresAt
                      ? `Válido até ${new Date(company.planExpiresAt).toLocaleDateString("pt-MZ")}`
                      : "Sem data de expiração"}
                  </p>
                </div>
                <Button
                  onClick={() => confirmPayment(company)}
                  disabled={savingCompanyId !== null}
                >
                  {savingCompanyId === company.id
                    ? "A activar..."
                    : `Confirmar pagamento e ${company.active ? "renovar" : "activar"} ${planDurationDays} dias`}
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
