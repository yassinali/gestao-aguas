"use client";

import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ChevronLeft, ChevronRight } from "lucide-react";

const COMPANY_PAGE_SIZE = 10;

type Company = {
  id: string;
  name: string;
  email: string;
  emailCutNotices: boolean;
  emailCutOrders: boolean;
};

type Settings = {
  startMinute: number;
  endMinute: number;
  delaySeconds: number;
};

type SettingsResponse = {
  settings: Settings;
  companies: Company[];
  timezone: string;
};

function minuteToTime(minute: number) {
  const safe = Number.isFinite(minute) ? Math.min(1439, Math.max(0, Math.floor(minute))) : 0;
  return `${String(Math.floor(safe / 60)).padStart(2, "0")}:${String(safe % 60).padStart(2, "0")}`;
}

function timeToMinute(value: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
}

export default function CutNotificationEmailsPage() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [search, setSearch] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/super-admin/cut-notification-emails", { cache: "no-store" })
      .then(async (response) => {
        const result = (await response.json()) as SettingsResponse & { error?: string };
        if (!response.ok) throw new Error(result.error || "Não foi possível carregar as configurações.");
        if (active) {
          setSettings(result.settings);
          setCompanies(result.companies);
        }
      })
      .catch((loadError: Error) => {
        if (active) setError(loadError.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const filteredCompanies = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("pt");
    if (!query) return companies;
    return companies.filter(
      (company) =>
        company.name.toLocaleLowerCase("pt").includes(query) ||
        company.email.toLocaleLowerCase("pt").includes(query),
    );
  }, [companies, search]);
  const totalPages = Math.max(
    1,
    Math.ceil(filteredCompanies.length / COMPANY_PAGE_SIZE),
  );
  const effectivePage = Math.min(currentPage, totalPages);
  const visibleCompanies = useMemo(() => {
    const start = (effectivePage - 1) * COMPANY_PAGE_SIZE;
    return filteredCompanies.slice(start, start + COMPANY_PAGE_SIZE);
  }, [effectivePage, filteredCompanies]);

  function setCompanyEmailType(
    companyId: string,
    type: "emailCutNotices" | "emailCutOrders",
    enabled: boolean,
  ) {
    setCompanies((current) =>
      current.map((company) =>
        company.id === companyId ? { ...company, [type]: enabled } : company,
      ),
    );
  }

  async function saveSettings() {
    if (!settings) return;
    setError("");
    setNotice("");

    if (settings.startMinute >= settings.endMinute) {
      setError("O início do envio deve ser anterior ao fim do envio.");
      return;
    }
    if (
      !Number.isInteger(settings.delaySeconds) ||
      settings.delaySeconds < 2 ||
      settings.delaySeconds > 30
    ) {
      setError("O atraso entre e-mails deve ser um número inteiro entre 2 e 30 segundos.");
      return;
    }

    setSaving(true);
    try {
      const response = await fetch("/api/super-admin/cut-notification-emails", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...settings,
          noticeCompanyIds: companies
            .filter((company) => company.emailCutNotices)
            .map((company) => company.id),
          orderCompanyIds: companies
            .filter((company) => company.emailCutOrders)
            .map((company) => company.id),
        }),
      });
      const result = (await response.json()) as SettingsResponse & { error?: string };
      if (!response.ok) throw new Error(result.error || "Não foi possível guardar as configurações.");
      setSettings(result.settings);
      setCompanies(result.companies);
      setNotice("Configurações guardadas e agendamento actualizado.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Não foi possível guardar as configurações.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-8">
      <div>
        <h1 className="text-2xl font-bold">Relatórios de avisos e ordens de corte</h1>
        <p className="mt-1 text-sm text-neutral-medium">
          Defina as empresas destinatárias e o intervalo diário dos envios. O Inngest selecciona aleatoriamente os horários dentro do período configurado, usando o horário de Moçambique.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Horário e intervalo entre e-mails</CardTitle>
          <CardDescription>
            Defina um intervalo no mesmo dia. O atraso configurado é respeitado entre os e-mails e no agendamento das tarefas.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5 sm:grid-cols-3">
          {loading ? (
            <p>A carregar configurações...</p>
          ) : settings ? (
            <>
              <div className="space-y-2">
                <Label htmlFor="digest-start">Início do envio</Label>
                <Input
                  id="digest-start"
                  type="time"
                  min="00:00"
                  max="23:58"
                  value={minuteToTime(settings.startMinute)}
                  onChange={(event) => {
                    const parsed = timeToMinute(event.target.value);
                    if (parsed !== null) {
                      setSettings({ ...settings, startMinute: parsed });
                    }
                  }}
                  disabled={saving}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="digest-end">Fim do envio</Label>
                <Input
                  id="digest-end"
                  type="time"
                  min="00:01"
                  max="23:59"
                  value={minuteToTime(settings.endMinute)}
                  onChange={(event) => {
                    const parsed = timeToMinute(event.target.value);
                    if (parsed !== null) {
                      setSettings({ ...settings, endMinute: parsed });
                    }
                  }}
                  disabled={saving}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="digest-delay">Atraso entre e-mails (segundos)</Label>
                <Input
                  id="digest-delay"
                  type="number"
                  min={2}
                  max={30}
                  step={1}
                  value={settings.delaySeconds}
                  onChange={(event) => {
                    const raw = Number(event.target.value);
                    if (Number.isFinite(raw)) {
                      setSettings({ ...settings, delaySeconds: Math.trunc(raw) });
                    }
                  }}
                  disabled={saving}
                />
                <p className="text-xs text-neutral-medium">Mínimo: 2 segundos. Máximo: 30 segundos.</p>
              </div>
            </>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Empresas destinatárias</CardTitle>
          <CardDescription>
            Seleccione separadamente quem recebe os avisos de corte e as ordens de corte.
          </CardDescription>
          <Input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setCurrentPage(1);
            }}
            placeholder="Pesquisar empresa ou e-mail"
            aria-label="Pesquisar empresa ou e-mail"
          />
        </CardHeader>
        <CardContent>
          {loading ? (
            <p>A carregar empresas...</p>
          ) : companies.length === 0 ? (
            <p>Não existem empresas registadas.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] text-left text-sm">
                <thead>
                  <tr className="border-b text-neutral-medium">
                    <th className="px-3 py-3 font-medium">Empresa e destinatário</th>
                    <th className="px-3 py-3 font-medium">Avisos de corte</th>
                    <th className="px-3 py-3 font-medium">Ordens de corte</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleCompanies.map((company) => (
                    <tr key={company.id} className="border-b last:border-0">
                      <td className="px-3 py-3">
                        <div className="font-medium">{company.name}</div>
                        <div className="text-xs text-neutral-medium">{company.email}</div>
                      </td>
                      <td className="px-3 py-3">
                        <Checkbox
                          id={`notice-${company.id}`}
                          checked={company.emailCutNotices}
                          onCheckedChange={(checked) =>
                            setCompanyEmailType(company.id, "emailCutNotices", checked === true)
                          }
                          disabled={saving}
                          aria-label={`Enviar avisos de corte para ${company.name}`}
                        />
                      </td>
                      <td className="px-3 py-3">
                        <Checkbox
                          id={`order-${company.id}`}
                          checked={company.emailCutOrders}
                          onCheckedChange={(checked) =>
                            setCompanyEmailType(company.id, "emailCutOrders", checked === true)
                          }
                          disabled={saving}
                          aria-label={`Enviar ordens de corte para ${company.name}`}
                        />
                      </td>
                    </tr>
                  ))}
                  {filteredCompanies.length === 0 && (
                    <tr>
                      <td colSpan={3} className="px-3 py-6 text-center text-neutral-medium">
                        Nenhuma empresa corresponde à pesquisa.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
          {filteredCompanies.length > 0 && (
            <div className="mt-4 flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-neutral-medium">
                A apresentar {(effectivePage - 1) * COMPANY_PAGE_SIZE + 1}–
                {Math.min(effectivePage * COMPANY_PAGE_SIZE, filteredCompanies.length)} de{" "}
                {filteredCompanies.length} empresas
                {search.trim() && ` (de ${companies.length} no total)`}
              </p>
              {totalPages > 1 && (
                <div className="flex items-center justify-between gap-3 sm:justify-end">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setCurrentPage((page) => Math.max(1, page - 1))
                    }
                    disabled={effectivePage <= 1}
                    aria-label="Página anterior"
                  >
                    <ChevronLeft className="mr-1 h-4 w-4" />
                    Anterior
                  </Button>
                  <span className="text-sm text-neutral-medium">
                    Página {effectivePage} de {totalPages}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setCurrentPage((page) => Math.min(totalPages, page + 1))
                    }
                    disabled={effectivePage >= totalPages}
                    aria-label="Página seguinte"
                  >
                    Seguinte
                    <ChevronRight className="ml-1 h-4 w-4" />
                  </Button>
                </div>
              )}
            </div>
          )}
          <div className="mt-6 space-y-3">
            <Button onClick={saveSettings} disabled={loading || saving || !settings}>
              {saving ? "A guardar..." : "Guardar configurações"}
            </Button>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            {notice && <p role="status" className="text-sm text-green-700">{notice}</p>}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
