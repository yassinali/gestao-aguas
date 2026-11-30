"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Search,
  Building2,
  Mail,
  Phone,
  Calendar,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Loader2,
} from "lucide-react";

type Company = {
  id: string;
  name: string;
  email: string;
  phone: string;
  createdAt: string;
  planExpiresAt: string | null;
  active: boolean;
  trialEndsAt?: string | null;
};

export default function CompaniesPage() {
  const [companies, setCompanies] = useState<Company[] | null>(null);
  const [planDurationDays, setPlanDurationDays] = useState<number>(30);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [savingCompanyId, setSavingCompanyId] = useState<string | null>(null);
  const [selectedCompany, setSelectedCompany] = useState<Company | null>(null);

  const loadCompanies = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const response = await fetch("/api/super-admin/companies");
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "Não foi possível carregar as empresas.");
      }
      setCompanies(result.companies);
      if (typeof result.planDurationDays === "number") {
        setPlanDurationDays(result.planDurationDays);
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Erro desconhecido.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCompanies();
  }, [loadCompanies]);

  async function handleConfirmPayment() {
    if (!selectedCompany) return;

    const companyToUpdate = selectedCompany;
    setError("");
    setSavingCompanyId(companyToUpdate.id);

    try {
      const response = await fetch("/api/super-admin/companies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ companyId: companyToUpdate.id }),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "Não foi possível activar o plano.");
      }

      setCompanies(
        (currentCompanies) =>
          currentCompanies?.map((currentCompany) =>
            currentCompany.id === companyToUpdate.id
              ? {
                  ...currentCompany,
                  active: true,
                  planExpiresAt: result.company?.paidUntil ?? currentCompany.planExpiresAt,
                }
              : currentCompany,
          ) ?? null,
      );
      setSelectedCompany(null);
    } catch (saveError) {
      setError(
        saveError instanceof Error ? saveError.message : "Não foi possível activar o plano.",
      );
    } finally {
      setSavingCompanyId(null);
    }
  }

  const filteredCompanies = useMemo(() => {
    if (!companies) return [];
    const term = search.trim().toLowerCase();
    if (!term) return companies;

    return companies.filter(
      (company) =>
        company.name.toLowerCase().includes(term) ||
        company.email.toLowerCase().includes(term) ||
        company.phone.toLowerCase().includes(term),
    );
  }, [companies, search]);

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-8">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-neutral-900">Empresas e planos</h1>
          <p className="mt-2 text-neutral-500">
            Consulte todas as empresas registadas e active ou renove o plano após confirmar o pagamento.
          </p>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg bg-red-50 p-4 text-sm text-red-800"
        >
          <AlertTriangle className="h-5 w-5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="relative flex items-center">
        <Search className="absolute left-3 h-4 w-4 text-neutral-400" />
        <Input
          placeholder="Pesquisar por empresa, e-mail ou telefone..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-md pl-9"
        />
      </div>

      {loading && (
        <div className="flex flex-col items-center justify-center py-12 text-neutral-500">
          <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
          <p className="mt-2 text-sm">A carregar as empresas...</p>
        </div>
      )}

      {!loading && filteredCompanies.length === 0 && (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center justify-center py-12 text-center text-neutral-500">
            <Building2 className="mb-2 h-10 w-10 text-neutral-300" />
            <p>Nenhuma empresa encontrada.</p>
          </CardContent>
        </Card>
      )}

      {!loading && filteredCompanies.length > 0 && (
        <div className="space-y-4">
          <p className="text-sm font-medium text-neutral-600">
            {filteredCompanies.length} de {companies?.length} empresa(s) registada(s)
          </p>

          <div className="grid gap-4">
            {filteredCompanies.map((company) => {
              const isTrial =
                !company.active &&
                Boolean(company.trialEndsAt) &&
                new Date(company.trialEndsAt as string) > new Date();
              const isSavingThis = savingCompanyId === company.id;

              return (
                <Card key={company.id} className="transition-all hover:border-neutral-300">
                  <CardHeader className="flex flex-col gap-3 pb-4 sm:flex-row sm:items-start sm:justify-between">
                    <div className="space-y-1">
                      <CardTitle className="flex items-center gap-2 text-xl">
                        <Building2 className="h-5 w-5 text-neutral-400" />
                        {company.name}
                      </CardTitle>
                      <CardDescription className="flex items-center gap-1.5 text-xs">
                        <Calendar className="h-3.5 w-3.5" />
                        Registada em {new Date(company.createdAt).toLocaleDateString("pt-MZ")}
                      </CardDescription>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {company.active ? (
                        <Badge className="border-emerald-200 bg-emerald-100 text-emerald-800 hover:bg-emerald-100">
                          <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                          Plano activo
                        </Badge>
                      ) : isTrial ? (
                        <Badge className="border-blue-200 bg-blue-100 text-blue-800 hover:bg-blue-100">
                          <Clock className="mr-1 h-3.5 w-3.5" />
                          Período de teste
                        </Badge>
                      ) : (
                        <Badge
                          variant="destructive"
                          className="border-amber-200 bg-amber-100 text-amber-800 hover:bg-amber-100"
                        >
                          <AlertTriangle className="mr-1 h-3.5 w-3.5" />
                          Plano expirado
                        </Badge>
                      )}
                    </div>
                  </CardHeader>

                  <CardContent className="flex flex-col gap-4 pt-0 sm:flex-row sm:items-end sm:justify-between">
                    <div className="space-y-2 text-sm text-neutral-600">
                      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-4">
                        <span className="flex items-center gap-1">
                          <Mail className="h-3.5 w-3.5 text-neutral-400" />
                          {company.email}
                        </span>
                        <span className="flex items-center gap-1">
                          <Phone className="h-3.5 w-3.5 text-neutral-400" />
                          {company.phone}
                        </span>
                      </div>
                      <p className="rounded border bg-neutral-50 p-2 text-xs font-medium text-neutral-500">
                        {company.planExpiresAt
                          ? `Válido até ${new Date(company.planExpiresAt).toLocaleDateString("pt-MZ")}`
                          : "Sem data de expiração"}
                      </p>
                    </div>

                    <Button
                      onClick={() => setSelectedCompany(company)}
                      disabled={savingCompanyId !== null}
                      size="sm"
                      className={`shrink-0 font-semibold ${
                        company.active
                          ? "bg-blue-600 text-white hover:bg-blue-700"
                          : "bg-emerald-600 text-white hover:bg-emerald-700"
                      }`}
                    >
                      {isSavingThis ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          A activar...
                        </>
                      ) : (
                        `Confirmar pagamento e ${company.active ? "renovar" : "activar"} ${planDurationDays} dias`
                      )}
                    </Button>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      <Dialog
        open={selectedCompany !== null}
        onOpenChange={(open) => {
          if (!open && savingCompanyId === null) {
            setSelectedCompany(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {selectedCompany?.active ? "Renovar plano da empresa" : "Activar plano da empresa"}
            </DialogTitle>
            <DialogDescription>
              {selectedCompany
                ? `Confirma que recebeu o pagamento referente à empresa ${selectedCompany.name} (${selectedCompany.email}) para adicionar ${planDurationDays} dias de acesso?`
                : ""}
            </DialogDescription>
          </DialogHeader>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => setSelectedCompany(null)}
              disabled={savingCompanyId !== null}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={handleConfirmPayment}
              disabled={savingCompanyId !== null}
            >
              {savingCompanyId !== null ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  A confirmar...
                </>
              ) : (
                `Confirmar e ${selectedCompany?.active ? "renovar" : "activar"} ${planDurationDays} dias`
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}