"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { AlertTriangle, Loader2, Save, Send, Sparkles } from "lucide-react";

type PricingSettings = {
  planPriceMzn: number;
  trialDurationDays: number;
  promoEnabled: boolean;
  promoPriceMzn: number | null;
  promoStartsAt: string | null;
  promoEndsAt: string | null;
  promoMaxRegistrations: number | null;
  promoRegistrationsClaimed: number;
};

type CompanyOption = {
  id: string;
  name: string;
  email: string;
  emailValid: boolean;
};

type ScheduledChange = {
  id: string;
  newPriceMzn: number;
  effectiveAt: string;
  targetMode: "ALL" | "SELECTED";
  targetCount: number;
  emailsSent: number;
  notificationSentAt: string | null;
};

function maputoDateValue(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Maputo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;
  return year && month && day ? `${year}-${month}-${day}` : "";
}

function maputoDateStart(value: string) {
  return new Date(`${value}T00:00:00+02:00`).toISOString();
}

function formatMzn(value: number) {
  return `${new Intl.NumberFormat("pt-MZ").format(value)} MT`;
}

export default function PricingPage() {
  const [settings, setSettings] = useState<PricingSettings | null>(null);
  const [planPrice, setPlanPrice] = useState("600");
  const [trialDurationDays, setTrialDurationDays] = useState("15");
  const [promoEnabled, setPromoEnabled] = useState(false);
  const [promoPrice, setPromoPrice] = useState("");
  const [promoStartsAt, setPromoStartsAt] = useState("");
  const [promoEndsAt, setPromoEndsAt] = useState("");
  const [promoLimit, setPromoLimit] = useState("");
  const [targetMode, setTargetMode] = useState<"ALL" | "SELECTED">("ALL");
  const [newPrice, setNewPrice] = useState("");
  const [effectiveAt, setEffectiveAt] = useState("");
  const [companySearch, setCompanySearch] = useState("");
  const [companies, setCompanies] = useState<CompanyOption[]>([]);
  const [selectedCompanyIds, setSelectedCompanyIds] = useState<string[]>([]);
  const [prompt, setPrompt] = useState("");
  const [emailSubject, setEmailSubject] = useState("");
  const [emailBody, setEmailBody] = useState("");
  const [scheduledChanges, setScheduledChanges] = useState<ScheduledChange[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [retryingScheduleId, setRetryingScheduleId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function loadPricing() {
    const response = await fetch("/api/super-admin/pricing", {
      cache: "no-store",
    });
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || "Não foi possível carregar os preços.");
    }

    const loaded = result.settings as PricingSettings;
    setSettings(loaded);
    setPlanPrice(String(loaded.planPriceMzn));
    setTrialDurationDays(String(loaded.trialDurationDays));
    setPromoEnabled(loaded.promoEnabled);
    setPromoPrice(loaded.promoPriceMzn === null ? "" : String(loaded.promoPriceMzn));
    setPromoStartsAt(maputoDateValue(loaded.promoStartsAt));
    setPromoEndsAt(maputoDateValue(loaded.promoEndsAt));
    setPromoLimit(
      loaded.promoMaxRegistrations === null
        ? ""
        : String(loaded.promoMaxRegistrations),
    );
    setScheduledChanges(result.scheduledChanges);
  }

  useEffect(() => {
    let active = true;
    loadPricing()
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

  useEffect(() => {
    if (targetMode !== "SELECTED") return;
    let active = true;
    const timeout = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({ search: companySearch });
        const response = await fetch(
          `/api/super-admin/pricing/companies?${params}`,
          { cache: "no-store" },
        );
        const result = await response.json();
        if (!response.ok) {
          throw new Error(result.error || "Não foi possível pesquisar empresas.");
        }
        if (active) setCompanies(result.companies);
      } catch (loadError) {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Não foi possível pesquisar empresas.",
          );
        }
      }
    }, 200);
    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [companySearch, targetMode]);

  function toggleCompany(companyId: string, checked: boolean) {
    setSelectedCompanyIds((current) =>
      checked
        ? [...new Set([...current, companyId])]
        : current.filter((id) => id !== companyId),
    );
  }

  async function savePricingSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setSavingSettings(true);
    try {
      const response = await fetch("/api/super-admin/pricing", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planPriceMzn: Number(planPrice),
          trialDurationDays: Number(trialDurationDays),
          promoEnabled,
          promoPriceMzn: promoEnabled ? Number(promoPrice) : null,
          promoStartsAt: promoEnabled ? maputoDateStart(promoStartsAt) : null,
          promoEndsAt: promoEnabled
            ? new Date(
                new Date(`${promoEndsAt}T00:00:00+02:00`).getTime() +
                  86_400_000 -
                  1,
              ).toISOString()
            : null,
          promoMaxRegistrations: promoEnabled ? Number(promoLimit) : null,
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "Não foi possível guardar os preços.");
      }
      setSettings(result.settings);
      setNotice("Preços e campanha de novos registos guardados.");
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Não foi possível guardar os preços.",
      );
    } finally {
      setSavingSettings(false);
    }
  }

  async function generateEmailDraft() {
    setError("");
    setNotice("");
    setGenerating(true);
    const effectiveDate = effectiveAt
      ? new Date(maputoDateStart(effectiveAt)).toLocaleDateString("pt-MZ", {
          timeZone: "Africa/Maputo",
        })
      : "";
    const target = targetMode === "ALL"
      ? "todas as empresas"
      : `${selectedCompanyIds.length} empresas selecionadas`;
    const details =
      `Escreva um email transaccional em português de Moçambique para informar ${target} ` +
      `que o preço da renovação do plano de 30 dias passará a ${newPrice || "[preço]"} MT ` +
      `a partir de ${effectiveDate || "[data]"}. Explique que a alteração é futura, ` +
      `mantenha um tom claro e profissional, não invente condições nem datas. ` +
      (prompt.trim() ? `Instruções adicionais: ${prompt.trim()}` : "");
    try {
      const response = await fetch("/api/super-admin/marketing/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: details }),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "Não foi possível gerar o email.");
      }
      setEmailSubject(result.subject);
      setEmailBody(result.body);
      setNotice("Rascunho criado. Reveja e edite o assunto e o texto antes de agendar.");
    } catch (generateError) {
      setError(
        generateError instanceof Error
          ? generateError.message
          : "Não foi possível gerar o email.",
      );
    } finally {
      setGenerating(false);
    }
  }

  async function schedulePriceChange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setSavingSchedule(true);
    try {
      const response = await fetch("/api/super-admin/pricing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          newPriceMzn: Number(newPrice),
          effectiveAt: maputoDateStart(effectiveAt),
          targetMode,
          companyIds:
            targetMode === "SELECTED" ? selectedCompanyIds : undefined,
          emailSubject,
          emailBody,
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(
          `${result.error || "Não foi possível agendar a alteração."}` +
            (result.acceptedCount
              ? ` Foram aceites ${result.acceptedCount} emails; use a opção de reenvio sem criar outro agendamento.`
              : ""),
        );
      }
      setNotice(
        `Alteração agendada. O serviço de email aceitou a mensagem para ${result.acceptedCount} empresas.`,
      );
      setNewPrice("");
      setEffectiveAt("");
      setEmailSubject("");
      setEmailBody("");
      await loadPricing();
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Não foi possível agendar a alteração.",
      );
      await loadPricing().catch(() => undefined);
    } finally {
      setSavingSchedule(false);
    }
  }

  async function retryNotification(scheduleId: string) {
    setError("");
    setNotice("");
    setRetryingScheduleId(scheduleId);
    try {
      const response = await fetch("/api/super-admin/pricing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scheduleId }),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(
          `${result.error || "Não foi possível enviar os emails."}` +
            (result.acceptedCount
              ? ` Já foram aceites ${result.acceptedCount} mensagens.`
              : ""),
        );
      }
      setNotice(`Notificação enviada para ${result.acceptedCount} empresas.`);
      await loadPricing();
    } catch (retryError) {
      setError(
        retryError instanceof Error
          ? retryError.message
          : "Não foi possível enviar os emails.",
      );
    } finally {
      setRetryingScheduleId(null);
    }
  }

  if (loading) {
    return <p className="p-8">A carregar preços dos planos...</p>;
  }

  return (
    <div className="space-y-6 p-4 sm:p-8">
      <header>
        <h1 className="text-3xl font-bold text-neutral-dark">Preços dos planos</h1>
        <p className="mt-2 text-neutral-medium">
          Configure o preço geral, ofertas limitadas para novos registos e
          alterações futuras para as empresas existentes.
        </p>
      </header>

      {error && (
        <div role="alert" className="flex items-start gap-2 rounded-md bg-red-50 p-3 text-sm text-red-800">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="rounded-md bg-emerald-50 p-3 text-sm text-emerald-800">
          {notice}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Preço de novos planos</CardTitle>
          <CardDescription>
            O preço fica associado à empresa no registo. O link de referência
            apresenta o mesmo preço e as condições da oferta activa.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={savePricingSettings} className="space-y-5">
            <div className="max-w-sm space-y-2">
              <Label htmlFor="plan-price">Preço normal por 30 dias (MT)</Label>
              <Input
                id="plan-price"
                type="number"
                min="0.01"
                step="0.01"
                required
                value={planPrice}
                onChange={(event) => setPlanPrice(event.target.value)}
              />
            </div>
            <div className="max-w-sm space-y-2">
              <Label htmlFor="trial-duration">Duração do período de teste (dias)</Label>
              <Input
                id="trial-duration"
                type="number"
                min="1"
                max="365"
                step="1"
                required
                value={trialDurationDays}
                onChange={(event) => setTrialDurationDays(event.target.value)}
              />
              <p className="text-xs text-neutral-medium">
                Aplicado às novas empresas registadas.
              </p>
            </div>

            <div className="flex items-start gap-3">
              <Checkbox
                id="promo-enabled"
                checked={promoEnabled}
                onCheckedChange={(checked) => setPromoEnabled(checked === true)}
              />
              <div>
                <Label htmlFor="promo-enabled" className="cursor-pointer font-medium">
                  Activar preço promocional limitado
                </Label>
                <p className="text-xs text-neutral-medium">
                  Os primeiros X registos no intervalo indicado recebem o preço
                  promocional; os restantes recebem o preço normal.
                </p>
              </div>
            </div>

            {promoEnabled && (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-2">
                  <Label htmlFor="promo-price">Preço promocional (MT)</Label>
                  <Input
                    id="promo-price"
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    value={promoPrice}
                    onChange={(event) => setPromoPrice(event.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="promo-limit">Número máximo de registos</Label>
                  <Input
                    id="promo-limit"
                    type="number"
                    min="1"
                    max="2147483647"
                    step="1"
                    inputMode="numeric"
                    aria-describedby="promo-limit-help"
                    required
                    value={promoLimit}
                    onChange={(event) => {
                      setPromoLimit(event.target.value);
                      setError("");
                    }}
                  />
                  <p id="promo-limit-help" className="text-xs text-neutral-medium">
                    Já utilizados:{" "}
                    {settings?.promoRegistrationsClaimed ?? 0}
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="promo-start">Início do período (Maputo)</Label>
                  <Input
                    id="promo-start"
                    type="date"
                    required
                    value={promoStartsAt}
                    onChange={(event) => setPromoStartsAt(event.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="promo-end">Fim do período (Maputo)</Label>
                  <Input
                    id="promo-end"
                    type="date"
                    required
                    value={promoEndsAt}
                    onChange={(event) => setPromoEndsAt(event.target.value)}
                  />
                </div>
              </div>
            )}

            <Button type="submit" disabled={savingSettings}>
              {savingSettings
                ? <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                : <Save className="mr-2 h-4 w-4" />}
              Guardar preços
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Alteração futura para empresas existentes</CardTitle>
          <CardDescription>
            A nova tarifa aplica-se às renovações a partir da data seleccionada.
            A notificação é enviada ao email da empresa assim que o agendamento
            for guardado. Para todas as empresas, a tarifa normal para novos
            registos também passa a ser esta a partir da data efectiva.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={schedulePriceChange} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="new-price">Novo preço por 30 dias (MT)</Label>
                <Input
                  id="new-price"
                  type="number"
                  min="1"
                  step="0.01"
                  required
                  value={newPrice}
                  onChange={(event) => setNewPrice(event.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="effective-at">Data de entrada em vigor (Maputo)</Label>
                <Input
                  id="effective-at"
                  type="date"
                  required
                  value={effectiveAt}
                  onChange={(event) => setEffectiveAt(event.target.value)}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="target-mode">Empresas abrangidas</Label>
              <select
                id="target-mode"
                value={targetMode}
                onChange={(event) =>
                  setTargetMode(event.target.value as "ALL" | "SELECTED")
                }
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm sm:max-w-sm"
              >
                <option value="ALL">Todas as empresas</option>
                <option value="SELECTED">Empresas seleccionadas</option>
              </select>
            </div>

            {targetMode === "SELECTED" && (
              <div className="space-y-3 rounded-md border p-4">
                <div className="space-y-2">
                  <Label htmlFor="company-search">Pesquisar empresas</Label>
                  <Input
                    id="company-search"
                    value={companySearch}
                    onChange={(event) => setCompanySearch(event.target.value)}
                    placeholder="Nome ou email (até 100 resultados)"
                  />
                </div>
                <p className="text-sm text-neutral-medium">
                  Seleccionadas: {selectedCompanyIds.length}
                </p>
                <div className="max-h-64 space-y-2 overflow-y-auto">
                  {companies.map((company) => (
                    <label
                      key={company.id}
                      className="flex items-center gap-3 rounded border p-2"
                    >
                      <Checkbox
                        checked={selectedCompanyIds.includes(company.id)}
                        disabled={!company.emailValid}
                        onCheckedChange={(checked) =>
                          toggleCompany(company.id, checked === true)
                        }
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{company.name}</span>
                        <span className="block truncate text-xs text-neutral-medium">
                          {company.email}
                        </span>
                      </span>
                      {!company.emailValid && <Badge variant="outline">Email inválido</Badge>}
                    </label>
                  ))}
                  {companies.length === 0 && (
                    <p className="text-sm text-neutral-medium">Nenhuma empresa encontrada.</p>
                  )}
                </div>
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="email-prompt">Instruções para a IA (opcional)</Label>
              <Textarea
                id="email-prompt"
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                placeholder="Ex.: explicar brevemente o motivo da alteração e agradecer às empresas."
                rows={2}
              />
              <Button
                type="button"
                variant="outline"
                disabled={generating || !newPrice || !effectiveAt}
                onClick={() => void generateEmailDraft()}
              >
                {generating
                  ? <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  : <Sparkles className="mr-2 h-4 w-4" />}
                Gerar rascunho com IA
              </Button>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="email-subject">Assunto do email</Label>
                <Input
                  id="email-subject"
                  maxLength={180}
                  required
                  value={emailSubject}
                  onChange={(event) => setEmailSubject(event.target.value)}
                />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="email-body">Texto do email</Label>
                <Textarea
                  id="email-body"
                  maxLength={10000}
                  required
                  rows={6}
                  value={emailBody}
                  onChange={(event) => setEmailBody(event.target.value)}
                />
                <p className="text-xs text-neutral-medium">
                  Use {"{{empresa}}"} para inserir o nome da empresa no texto.
                </p>
              </div>
            </div>

            <Button
              type="submit"
              disabled={
                savingSchedule ||
                (targetMode === "SELECTED" && selectedCompanyIds.length === 0)
              }
            >
              {savingSchedule
                ? <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                : <Send className="mr-2 h-4 w-4" />}
              Agendar e notificar
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Alterações agendadas</CardTitle>
          <CardDescription>
            Agendamentos com email pendente não são aplicados até a notificação
            ser aceite pelo serviço de envio.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {scheduledChanges.length === 0 ? (
            <p className="text-sm text-neutral-medium">Não há alterações pendentes.</p>
          ) : scheduledChanges.map((change) => (
            <div
              key={change.id}
              className="flex flex-col gap-3 rounded-md border p-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div>
                <p className="font-medium">
                  {formatMzn(change.newPriceMzn)} por 30 dias ·{" "}
                  {new Date(change.effectiveAt).toLocaleDateString("pt-MZ", {
                    timeZone: "Africa/Maputo",
                  })}
                </p>
                <p className="text-xs text-neutral-medium">
                  {change.targetMode === "ALL"
                    ? "Todas as empresas"
                    : `${change.targetCount} empresas seleccionadas`}
                </p>
              </div>
              {change.notificationSentAt ? (
                <Badge variant="secondary">Notificadas</Badge>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  disabled={retryingScheduleId === change.id}
                  onClick={() => void retryNotification(change.id)}
                >
                  {retryingScheduleId === change.id
                    ? <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    : <Send className="mr-2 h-4 w-4" />}
                  Reenviar email ({change.emailsSent})
                </Button>
              )}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
