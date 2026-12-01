"use client";

import { useEffect, useState, type ChangeEvent, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ShieldCheck } from "lucide-react";

type Company = { id: string; name: string };
type CompanyContext = { companies: Company[]; selectedCompanyId: string | null };

export function SuperAdminWorkspace({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [context, setContext] = useState<CompanyContext | null>(null);
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    fetch("/api/super-admin/company-context")
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Não foi possível carregar as empresas.");
        setContext(result);
      })
      .catch((fetchError: Error) => setError(fetchError.message));
  }, []);

  async function selectCompany(event: ChangeEvent<HTMLSelectElement>) {
    const companyId = event.target.value;
    if (!companyId || !context) return;

    setError("");
    setIsSaving(true);
    try {
      const response = await fetch("/api/super-admin/company-context", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ companyId }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível seleccionar a empresa.");

      setContext({ ...context, selectedCompanyId: result.company.id });
    } catch (selectError) {
      setError(selectError instanceof Error ? selectError.message : "Não foi possível seleccionar a empresa.");
    } finally {
      setIsSaving(false);
    }
  }

  if (!context) {
    return (
      <div className="space-y-3 p-6">
        <p>A carregar as empresas...</p>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      </div>
    );
  }

  const selectedCompany = context.companies.find((company) => company.id === context.selectedCompanyId);
  const canRenderWithoutCompany =
    pathname.startsWith("/dashboard/tickets") ||
    pathname.startsWith("/dashboard/ticket-management") ||
    pathname.startsWith("/dashboard/companies") ||
    pathname.startsWith("/dashboard/marketing") ||
    pathname.startsWith("/dashboard/auth-settings");

  return (
    <div className="space-y-5 p-4 sm:p-6">
      <div className="flex items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-amber-950">
        <ShieldCheck className="h-5 w-5 shrink-0 text-amber-700" />
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-amber-800">Área do Super Admin</p>
          <p className="text-sm">Gestão global da plataforma</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-white p-4">
        <label htmlFor="super-admin-company" className="text-sm font-semibold">Empresa activa</label>
        <select
          id="super-admin-company"
          value={context.selectedCompanyId ?? ""}
          onChange={selectCompany}
          disabled={isSaving}
          className="h-10 min-w-56 rounded-md border border-neutral-300 bg-white px-3 text-sm"
        >
          <option value="" disabled>Seleccione uma empresa</option>
          {context.companies.map((company) => (
            <option key={company.id} value={company.id}>{company.name}</option>
          ))}
        </select>
        {selectedCompany && (
          <span className="text-xs text-neutral-medium">As operações e os dados ficam limitados a esta empresa.</span>
        )}
      </div>

      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {!selectedCompany && !canRenderWithoutCompany ? (
        <Card>
          <CardHeader><CardTitle>Seleccione uma empresa</CardTitle></CardHeader>
          <CardContent>
            {context.companies.length === 0
              ? "Ainda não existem empresas registadas. Pode continuar a gerir tickets."
              : "Escolha uma empresa para aceder aos seus clientes, facturas, pagamentos e restantes áreas."}
          </CardContent>
        </Card>
      ) : (
        <div key={context.selectedCompanyId ?? "tickets"}>{children}</div>
      )}
    </div>
  );
}
