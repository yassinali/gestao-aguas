"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Check,
  Copy,
  Gift,
  Info,
  Link2,
  Loader2,
  Share2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useSessionData } from "@/lib/hooks/useSessionData";

type ReferralDashboard = {
  referralCode: string;
  referralCount: number;
  qualifiedReferralCount: number;
  planPriceMzn: number;
  signupPlanPriceMzn: number;
  signupPromoPriceMzn: number | null;
  signupPromoRegistrationsRemaining: number;
  signupPromoEndsAt: string | null;
  discountPercentage: number;
  discountAmountMzn: number;
  discountedPriceMzn: number;
  discountPerPaidCompanyPercentage: number;
  maxDiscountPercentage: number;
  trialDurationDays: number;
  planDurationDays: number;
};

function formatMzn(value: number): string {
  return `${new Intl.NumberFormat("pt-MZ").format(value)} MT`;
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Tenta método alternativo abaixo
    }
  }

  if (typeof document === "undefined") return false;

  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand("copy");
    document.body.removeChild(textarea);
    return copied;
  } catch {
    return false;
  }
}

function DashboardSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="A carregar referências">
      <div className="h-36 animate-pulse rounded-xl border border-neutral-200 bg-neutral-100/80" />
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="h-28 animate-pulse rounded-xl border border-neutral-200 bg-neutral-100/80" />
        <div className="h-28 animate-pulse rounded-xl border border-neutral-200 bg-neutral-100/80" />
        <div className="h-28 animate-pulse rounded-xl border border-neutral-200 bg-neutral-100/80" />
      </div>
      <div className="h-44 animate-pulse rounded-xl border border-neutral-200 bg-neutral-100/80" />
    </div>
  );
}

export default function ReferralsPage() {
  const { data: session, isPending: sessionPending } = useSessionData();
  const [dashboard, setDashboard] = useState<ReferralDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [copyNotice, setCopyNotice] = useState("");
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [origin, setOrigin] = useState("");

  useEffect(() => {
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
    }
  }, []);

  const loadReferrals = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const response = await fetch("/api/referrals", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "Não foi possível carregar as referências.");
      }
      setDashboard(result);
    } catch (fetchError) {
      setError(
        fetchError instanceof Error
          ? fetchError.message
          : "Não foi possível carregar as referências.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (sessionPending) return;
    if (session?.user.role !== "ADMIN") {
      setLoading(false);
      return;
    }
    loadReferrals();
  }, [session, sessionPending, loadReferrals]);

  const referralLink = useMemo(() => {
    if (!dashboard || !origin) return "";
    return `${origin}/r/${encodeURIComponent(dashboard.referralCode)}`;
  }, [dashboard, origin]);

  const pendingOrTrialCount = useMemo(() => {
    if (!dashboard) return 0;
    return Math.max(0, dashboard.referralCount - dashboard.qualifiedReferralCount);
  }, [dashboard]);

  async function handleCopyCode() {
    if (!dashboard) return;
    const ok = await copyTextToClipboard(dashboard.referralCode);
    if (!ok) {
      setCopyNotice(
        "Não foi possível copiar o código automaticamente. Selecione e copie manualmente.",
      );
      return;
    }
    setCopyNotice("");
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 2000);
  }

  async function handleCopyLink() {
    if (!referralLink) return;
    const ok = await copyTextToClipboard(referralLink);
    if (!ok) {
      setCopyNotice(
        "Não foi possível copiar o link automaticamente. Copie o endereço manualmente.",
      );
      return;
    }
    setCopyNotice("");
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 2000);
  }

  function handleShareWhatsApp() {
    if (!referralLink || !dashboard) return;

    const message = [
      "🌊 Conheça o AquaFlow para gerir a sua empresa de água.",
      "",
      `✅ ${dashboard.trialDurationDays} dias de teste grátis, a partir da criação da conta.`,
      "✅ Gestão de clientes, contratos, contadores e leituras.",
      "✅ Emissão e acompanhamento de facturas e pagamentos.",
      "✅ Sem pagamento imediato durante o teste.",
      "",
      `Depois do teste, o plano custa ${dashboard.signupPlanPriceMzn} MT por ${dashboard.planDurationDays} dias.`,
      ...(dashboard.signupPromoPriceMzn !== null
        ? [
            `Actualmente restam ${dashboard.signupPromoRegistrationsRemaining} preços promocionais de ${dashboard.signupPromoPriceMzn} MT, até ${dashboard.signupPromoEndsAt ? new Date(dashboard.signupPromoEndsAt).toLocaleDateString("pt-MZ", { timeZone: "Africa/Maputo" }) : "ao fim do período definido"}.`,
          ]
        : []),
      "Pagamento por e-Mola (872366292) ou M-Pesa (845374723); envie o comprovativo para o WhatsApp 872366292.",
      "",
      `A empresa que partilhou o convite pode receber ${dashboard.discountPerPaidCompanyPercentage}% de desconto por cada empresa indicada que confirme o primeiro plano normal, até ${dashboard.maxDiscountPercentage}%. Este desconto pertence a quem indicou; não é aplicado automaticamente à nova empresa.`,
      "",
      "Veja os benefícios e registe-se pelo link:",
      referralLink,
    ].join("\n");

    window.open(
      `https://wa.me/?text=${encodeURIComponent(message)}`,
      "_blank",
      "noopener,noreferrer",
    );
  }

  if (sessionPending) {
    return (
      <div className="flex w-full items-center gap-2 px-4 py-6 text-neutral-600 sm:px-6">
        <Loader2 className="h-4 w-4 animate-spin" />
        <span>A carregar...</span>
      </div>
    );
  }

  if (session?.user.role !== "ADMIN") {
    return (
      <div className="w-full px-4 py-6 sm:px-6">
        <p role="alert" className="text-sm text-red-700">
          Apenas o administrador da empresa pode consultar as referências.
        </p>
      </div>
    );
  }

  return (
    <div className="w-full space-y-5 px-4 py-4 sm:px-6 sm:py-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-neutral-900 sm:text-3xl">
          Referências e descontos
        </h1>
        <p className="mt-1 text-sm text-neutral-600 sm:text-base">
          Consulte os totais de adesões e o desconto acumulado, sem expor dados individuais das
          empresas.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      {copyNotice && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900"
        >
          <Info className="h-4 w-4 shrink-0 text-amber-700" />
          <span>{copyNotice}</span>
        </div>
      )}

      {loading && !dashboard && <DashboardSkeleton />}

      {dashboard && (
        <>
          <Card className="border-neutral-200/90">
            <CardHeader className="pb-3">
              <CardTitle className="text-lg">O seu código de referência</CardTitle>
              <CardDescription>
                Partilhe o link: a página explica o teste, as funcionalidades e as condições do
                plano.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <code className="rounded-md border border-neutral-200 bg-neutral-100 px-4 py-2 font-mono text-base font-bold tracking-wider text-neutral-900 sm:text-lg">
                  {dashboard.referralCode}
                </code>
                <Button type="button" variant="outline" onClick={handleCopyCode}>
                  {copiedCode ? (
                    <Check className="mr-2 h-4 w-4 text-emerald-600" />
                  ) : (
                    <Copy className="mr-2 h-4 w-4" />
                  )}
                  {copiedCode ? "Copiado" : "Copiar código"}
                </Button>
                <Button type="button" onClick={handleShareWhatsApp}>
                  <Share2 className="mr-2 h-4 w-4" />
                  Partilhar benefícios no WhatsApp
                </Button>
                <Button type="button" variant="outline" onClick={handleCopyLink}>
                  {copiedLink ? (
                    <Check className="mr-2 h-4 w-4 text-emerald-600" />
                  ) : (
                    <Copy className="mr-2 h-4 w-4" />
                  )}
                  {copiedLink ? "Link copiado" : "Copiar link"}
                </Button>
              </div>

              {referralLink && (
                <div className="flex items-center gap-1.5 text-xs text-neutral-500">
                  <Link2 className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{referralLink}</span>
                </div>
              )}
            </CardContent>
          </Card>

          <div className="grid gap-4 sm:grid-cols-3">
            <Card className="border-neutral-200/90">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-neutral-600">
                  Empresas que usaram o código
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-neutral-900 tabular-nums">
                  {dashboard.referralCount}
                </div>
                {pendingOrTrialCount > 0 && (
                  <p className="mt-1 text-xs text-neutral-500">
                    {pendingOrTrialCount} em teste ou ainda sem plano pago
                  </p>
                )}
              </CardContent>
            </Card>

            <Card className="border-neutral-200/90">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-neutral-600">
                  Empresas que aderiram a um plano pago
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-neutral-900 tabular-nums">
                  {dashboard.qualifiedReferralCount}
                </div>
                <p className="mt-1 text-xs text-neutral-500">
                  +{dashboard.discountPerPaidCompanyPercentage}% por empresa confirmada
                </p>
              </CardContent>
            </Card>

            <Card className="border-neutral-200/90">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-neutral-600">
                  Desconto actual
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="flex items-center gap-2 text-2xl font-bold text-neutral-900 tabular-nums">
                  <Gift className="h-5 w-5 text-blue-600" />
                  <span>{dashboard.discountPercentage}%</span>
                </div>
                <p className="mt-1 text-xs text-neutral-500">
                  Limite máximo de {dashboard.maxDiscountPercentage}%
                </p>
              </CardContent>
            </Card>
          </div>

          <Card className="border-neutral-200/90">
            <CardHeader className="pb-3">
              <CardTitle className="text-lg">Como o desconto é calculado</CardTitle>
              <CardDescription>
                O desconto pertence à empresa dona deste código, não à empresa indicada. Cada
                empresa indicada que tiver o primeiro plano normal confirmado acrescenta{" "}
                {dashboard.discountPerPaidCompanyPercentage}%, até ao máximo de{" "}
                {dashboard.maxDiscountPercentage}%. As indicações continuam a contar nas
                renovações.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-lg border border-neutral-200 bg-neutral-50/70 p-3.5">
                  <p className="text-xs font-medium text-neutral-500">
                    Preço normal ({dashboard.planDurationDays} dias)
                  </p>
                  <p className="mt-1 text-lg font-semibold text-neutral-900 tabular-nums">
                    {formatMzn(dashboard.planPriceMzn)}
                  </p>
                </div>

                <div className="rounded-lg border border-neutral-200 bg-neutral-50/70 p-3.5">
                  <p className="text-xs font-medium text-neutral-500">
                    Desconto acumulado ({dashboard.discountPercentage}%)
                  </p>
                  <p className="mt-1 text-lg font-semibold text-emerald-700 tabular-nums">
                    −{formatMzn(dashboard.discountAmountMzn)}
                  </p>
                </div>

                <div className="rounded-lg border border-blue-200/80 bg-blue-50/40 p-3.5">
                  <p className="text-xs font-medium text-blue-900">
                    Valor do plano com desconto
                  </p>
                  <p className="mt-1 text-xl font-bold text-neutral-900 tabular-nums">
                    {formatMzn(dashboard.discountedPriceMzn)}
                  </p>
                </div>
              </div>

              <p className="text-xs text-neutral-500">
                Apenas empresas que confirmaram o primeiro plano normal aumentam o desconto; as que
                estão em teste ou ainda não pagaram não contam.
              </p>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}