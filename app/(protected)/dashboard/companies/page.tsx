"use client";

import { useCallback, useEffect, useState, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { 
  Search, 
  Building2, 
  Mail, 
  Phone, 
  Calendar, 
  CheckCircle2, 
  AlertTriangle, 
  Clock, 
  Loader2 
} from "lucide-react";

type Company = {
  id: string;
  name: string;
  email: string;
  phone: string;
  createdAt: string;
  planExpiresAt: string | null;
  active: boolean;
  trialEndsAt?: string | null; // Adicionado para lidar com o teste de 15 dias de image_3.png
};

export default function CompaniesPage() {
  const [companies, setCompanies] = useState<Company[] | null>(null);
  const [planDurationDays, setPlanDurationDays] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [savingCompanyId, setSavingCompanyId] = useState<string | null>(null);

  const loadCompanies = useCallback(async () => {
    try {
      setLoading(true);
      const response = await fetch("/api/super-admin/companies");
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível carregar as empresas.");
      setCompanies(result.companies);
      setPlanDurationDays(result.planDurationDays || 30);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Erro desconhecido.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCompanies();
  }, [loadCompanies]);

  async function confirmPayment(company: Company) {
    const confirmAction = window.confirm(
      `Deseja mesmo confirmar o pagamento e renovar o plano da ${company.name} por mais ${planDurationDays} dias?`
    );
    if (!confirmAction) return;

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

  const filteredCompanies = useMemo(() => {
    if (!companies) return [];
    return companies.filter((company) =>
      company.name.toLowerCase().includes(search.toLowerCase()) ||
      company.email.toLowerCase().includes(search.toLowerCase()) ||
      company.phone.includes(search)
    );
  }, [companies, search]);

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-8">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-neutral-900">Empresas e Planos</h1>
          <p className="mt-2 text-neutral-500">
            Consulte todas as empresas registadas e active ou renove o plano após confirmar o pagamento.
          </p>
        </div>
      </div>

      {error && (
        <div role="alert" className="flex items-center gap-2 rounded-lg bg-red-50 p-4 text-sm text-red-800">
          <AlertTriangle className="h-5 w-5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Pesquisa Rápida */}
      <div className="relative flex items-center">
        <Search className="absolute left-3 h-4 w-4 text-neutral-400" />
        <Input
          placeholder="Pesquisar por empresa, e-mail ou telefone..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-9 max-w-md"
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
            <Building2 className="h-10 w-10 text-neutral-300 mb-2" />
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
              const isTrial = !company.active && company.trialEndsAt && new Date(company.trialEndsAt) > new Date();
              
              return (
                <Card key={company.id} className="transition-all hover:border-neutral-300">
                  <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between pb-4">
                    <div className="space-y-1">
                      <CardTitle className="text-xl flex items-center gap-2">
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
                        <Badge className="bg-emerald-100 hover:bg-emerald-100 text-emerald-800 border-emerald-200">
                          <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                          Plano activo
                        </Badge>
                      ) : isTrial ? (
                        <Badge className="bg-blue-100 hover:bg-blue-100 text-blue-800 border-blue-200">
                          <Clock className="mr-1 h-3.5 w-3.5" />
                          Período de teste
                        </Badge>
                      ) : (
                        <Badge variant="destructive" className="bg-amber-100 hover:bg-amber-100 text-amber-800 border-amber-200">
                          <AlertTriangle className="mr-1 h-3.5 w-3.5" />
                          Plano expirado
                        </Badge>
                      )}
                    </div>
                  </CardHeader>
                  
                  <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between pt-0">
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
                      <p className="text-xs text-neutral-500 font-medium bg-neutral-50 p-2 rounded border">
                        {company.planExpiresAt
                          ? `Válido até ${new Date(company.planExpiresAt).toLocaleDateString("pt-MZ")}`
                          : "Sem data de expiração"}
                      </p>
                    </div>
                    
                    <Button
                      onClick={() => confirmPayment(company)}
                      disabled={savingCompanyId !== null}
                      size="sm"
                      className={`font-semibold shrink-0 ${
                        company.active 
                          ? "bg-blue-600 hover:bg-blue-700 text-white" 
                          : "bg-emerald-600 hover:bg-emerald-700 text-white"
                      }`}
                    >
                      {savingCompanyId === company.id ? (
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
    </div>
  );
}