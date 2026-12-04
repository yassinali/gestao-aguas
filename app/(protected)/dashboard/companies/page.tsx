"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  AlertTriangle,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Loader2,
  Mail,
  Phone,
  Search,
} from "lucide-react";

type Company = {
  id: string;
  name: string;
  email: string;
  phone: string;
  createdAt: string;
  paidUntil: string | null;
  planPriceMzn: number;
  planExpiresAt: string | null;
  active: boolean;
  trialEndsAt?: string | null;
  lastAccessAt: string | null;
  lastAccessBy: { name: string; email: string } | null;
};

type Pagination = {
  currentPage: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
};

export default function CompaniesPage() {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [planDurationDays, setPlanDurationDays] = useState<number>(30);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [savingCompanyId, setSavingCompanyId] = useState<string | null>(null);
  const [selectedCompany, setSelectedCompany] = useState<Company | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(async () => {
      try {
        setLoading(true);
        setError("");
        const params = new URLSearchParams({
          page: String(currentPage),
          search,
        });
        const response = await fetch(`/api/super-admin/companies?${params}`, {
          signal: controller.signal,
        });
        const result = await response.json();
        if (!response.ok) {
          throw new Error(result.error || "Não foi possível carregar as empresas.");
        }
        setCompanies(result.companies);
        setPagination(result.pagination);
        if (typeof result.planDurationDays === "number") {
          setPlanDurationDays(result.planDurationDays);
        }
      } catch (loadError) {
        if (!controller.signal.aborted) {
          setError(loadError instanceof Error ? loadError.message : "Erro desconhecido.");
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 200);

    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [currentPage, search]);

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

      setCompanies((currentCompanies) =>
        currentCompanies.map((currentCompany) =>
          currentCompany.id === companyToUpdate.id
            ? {
                ...currentCompany,
                active: true,
              paidUntil: result.company?.paidUntil ?? currentCompany.paidUntil,
              planExpiresAt: result.company?.paidUntil ?? currentCompany.planExpiresAt,
              }
            : currentCompany,
        ),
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

  const isTrial = (company: Company) => {
    if (!company.trialEndsAt) return false;
    const trialEndsAt = new Date(company.trialEndsAt).getTime();
    return (
      trialEndsAt > Date.now() &&
      (!company.paidUntil || trialEndsAt >= new Date(company.paidUntil).getTime())
    );
  };

  return (
    <div className="w-full space-y-5 p-4 sm:p-6 lg:p-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">
          Empresas e planos
        </h1>
        <p className="mt-1 text-sm text-neutral-500">
          Consulte os registos, os acessos recentes e o estado dos planos.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-800"
        >
          <AlertTriangle className="h-5 w-5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-lg">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
          <Input
            placeholder="Pesquisar por empresa, e-mail ou telefone..."
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setCurrentPage(1);
            }}
            className="h-10 pl-9 text-sm"
          />
        </div>
        {pagination && (
          <p className="text-sm text-neutral-500">
            {pagination.totalCount} empresa(s) registada(s)
          </p>
        )}
      </div>

      <Card className="overflow-hidden">
        {loading ? (
          <CardContent className="flex items-center justify-center gap-2 py-12 text-sm text-neutral-500">
            <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
            A carregar as empresas...
          </CardContent>
        ) : companies.length === 0 ? (
          <CardContent className="flex flex-col items-center justify-center py-12 text-center text-sm text-neutral-500">
            <Building2 className="mb-2 h-9 w-9 text-neutral-300" />
            <p>Nenhuma empresa encontrada.</p>
          </CardContent>
        ) : (
          <>
            <Table>
              <TableHeader className="bg-neutral-50">
                <TableRow>
                  <TableHead className="text-xs uppercase tracking-wide text-neutral-500">
                    Empresa
                  </TableHead>
                  <TableHead className="text-xs uppercase tracking-wide text-neutral-500">
                    Contacto
                  </TableHead>
                  <TableHead className="text-xs uppercase tracking-wide text-neutral-500">
                    Registada
                  </TableHead>
                  <TableHead className="text-xs uppercase tracking-wide text-neutral-500">
                    Último acesso
                  </TableHead>
                  <TableHead className="text-xs uppercase tracking-wide text-neutral-500">
                    Plano
                  </TableHead>
                  <TableHead className="text-xs uppercase tracking-wide text-neutral-500">
                    Expiração
                  </TableHead>
                  <TableHead className="text-right text-xs uppercase tracking-wide text-neutral-500">
                    Acção
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {companies.map((company) => {
                  const isSavingThis = savingCompanyId === company.id;
                  const isRenewal = company.active && !isTrial(company);

                  return (
                    <TableRow key={company.id} className="hover:bg-neutral-50">
                      <TableCell className="min-w-48">
                        <div className="flex items-center gap-2">
                          <Building2 className="h-4 w-4 shrink-0 text-neutral-400" />
                          <span className="truncate text-sm font-medium text-neutral-900">
                            {company.name}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="min-w-56">
                        <div className="space-y-1 text-xs text-neutral-600">
                          <span className="flex items-center gap-1.5">
                            <Mail className="h-3.5 w-3.5 shrink-0 text-neutral-400" />
                            {company.email}
                          </span>
                          <span className="flex items-center gap-1.5">
                            <Phone className="h-3.5 w-3.5 shrink-0 text-neutral-400" />
                            {company.phone}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="text-xs text-neutral-600">
                        <span className="flex items-center gap-1.5">
                          <Calendar className="h-3.5 w-3.5 text-neutral-400" />
                          {new Date(company.createdAt).toLocaleDateString("pt-MZ")}
                        </span>
                      </TableCell>
                      <TableCell className="min-w-48">
                        {company.lastAccessAt ? (
                          <div className="space-y-0.5">
                            <span className="flex items-center gap-1.5 text-xs font-medium text-neutral-700">
                              <Clock className="h-3.5 w-3.5 text-neutral-400" />
                              {new Date(company.lastAccessAt).toLocaleString("pt-MZ", {
                                dateStyle: "short",
                                timeStyle: "short",
                              })}
                            </span>
                            {company.lastAccessBy && (
                              <div className="pl-5 text-xs text-neutral-500">
                                <p>{company.lastAccessBy.name}</p>
                                <p>{company.lastAccessBy.email}</p>
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-neutral-400">Sem acessos registados</span>
                        )}
                      </TableCell>
                      <TableCell className="space-y-2">
                            {company.active ? (
                          <Badge className="whitespace-nowrap border-emerald-200 bg-emerald-100 text-xs text-emerald-800 hover:bg-emerald-100">
                            <CheckCircle2 className="mr-1 h-3 w-3" />
                            {isTrial(company) ? "Período de teste" : "Activo"}
                          </Badge>
                        ) : (
                          <Badge
                            variant="destructive"
                            className="whitespace-nowrap border-amber-200 bg-amber-100 text-xs text-amber-800 hover:bg-amber-100"
                          >
                            <AlertTriangle className="mr-1 h-3 w-3" />
                            Expirado
                          </Badge>
                        )}
                        <p className="text-xs text-neutral-500">
                          {new Intl.NumberFormat("pt-MZ").format(company.planPriceMzn)} MT / 30 dias
                        </p>
                      </TableCell>
                      <TableCell className="text-xs text-neutral-600">
                        {company.planExpiresAt
                          ? new Date(company.planExpiresAt).toLocaleDateString("pt-MZ")
                          : "Sem expiração"}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          onClick={() => setSelectedCompany(company)}
                          disabled={savingCompanyId !== null}
                          size="sm"
                          variant={isRenewal ? "outline" : "default"}
                          className={`whitespace-nowrap text-xs ${
                            isRenewal
                              ? "rounded-full border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 hover:text-amber-900"
                              : "rounded-md bg-emerald-600 text-white hover:bg-emerald-700"
                          }`}
                        >
                          {isSavingThis ? (
                            <>
                              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                              {isRenewal ? "A renovar..." : "A activar..."}
                            </>
                          ) : (
                            `Confirmar e ${isRenewal ? "renovar" : "activar"}`
                          )}
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>

            {pagination && pagination.totalPages > 1 && (
              <div className="flex flex-col gap-3 border-t px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-neutral-500">
                  A mostrar {(pagination.currentPage - 1) * pagination.pageSize + 1}–
                  {Math.min(
                    pagination.currentPage * pagination.pageSize,
                    pagination.totalCount,
                  )}{" "}
                  de {pagination.totalCount}
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage((page) => page - 1)}
                    disabled={pagination.currentPage <= 1 || loading}
                  >
                    <ChevronLeft className="mr-1 h-4 w-4" />
                    Anterior
                  </Button>
                  <span className="min-w-24 text-center text-xs text-neutral-600">
                    Página {pagination.currentPage} de {pagination.totalPages}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage((page) => page + 1)}
                    disabled={pagination.currentPage >= pagination.totalPages || loading}
                  >
                    Seguinte
                    <ChevronRight className="ml-1 h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </Card>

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
              {selectedCompany?.active && !isTrial(selectedCompany)
                ? "Renovar plano da empresa"
                : "Activar plano da empresa"}
            </DialogTitle>
            <DialogDescription>
              {selectedCompany
                ? `Confirma que recebeu ${new Intl.NumberFormat("pt-MZ").format(selectedCompany.planPriceMzn)} MT da empresa ${selectedCompany.name} (${selectedCompany.email}) para adicionar ${planDurationDays} dias de acesso?`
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
                `Confirmar e ${
                  selectedCompany?.active && !isTrial(selectedCompany)
                    ? "renovar"
                    : "activar"
                } ${planDurationDays} dias`
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
