"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Copy, Gift, Share2, AlertCircle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useSessionData } from "@/lib/hooks/useSessionData";

type ReferralDashboard = {
  referralCode: string;
  referralCount: number;
  qualifiedReferralCount: number;
  planPriceMzn: number;
  discountPercentage: number;
  discountAmountMzn: number;
  discountedPriceMzn: number;
  discountPerPaidCompanyPercentage: number;
  maxDiscountPercentage: number;
  trialDurationDays: number;
  planDurationDays: number;
};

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

export default function ReferralsPage() {
  const { data: session, isPending: sessionPending } = useSessionData();
  const [dashboard, setDashboard] = useState<ReferralDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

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
        fetchError instanceof Error ? fetchError.message : "Não foi possível carregar as referências.",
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

  function getReferralLink(): string {
    if (!dashboard || typeof window === "undefined") return "";
    return `${window.location.origin}/r/${encodeURIComponent(dashboard.referralCode)}`;
  }

  async function handleCopyCode() {
    if (!dashboard) return;
    const ok = await copyTextToClipboard(dashboard.referralCode);
    if (!ok) {
      setError("Não foi possível copiar automaticamente. Selecione e copie o código.");
      return;
    }
    setError("");
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 2000);
  }

  async function handleCopyLink() {
    const referralLink = getReferralLink();
    if (!referralLink) return;
    const ok = await copyTextToClipboard(referralLink);
    if (!ok) {
      setError("Não foi possível copiar automaticamente. Copie o link manualmente.");
      return;
    }
    setError("");
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 2000);
  }

  function handleShareWhatsApp() {
    const referralLink = getReferralLink();
    if (!referralLink || !dashboard) return;

    const message = [
      "🌊 Conheça o AquaFlow para gerir a sua empresa de água.",
      "",
      `✅ ${dashboard.trialDurationDays} dias de teste grátis, a partir da criação da conta.`,
      "✅ Gestão de clientes, contratos, contadores e leituras.",
      "✅ Emissão e acompanhamento de facturas e pagamentos.",
      "✅ Sem pagamento imediato durante o teste.",
      "",
      `Depois do teste, o plano custa ${dashboard.planPriceMzn} MT por ${dashboard.planDurationDays} dias. Pagamento por e-Mola (872366292) ou M-Pesa (845374723); envie o comprovativo para o WhatsApp 872366292.`,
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
      <div className="mx-auto flex max-w-5xl items-center gap-2 p-4 text-neutral-600 sm:p-8">
        <Loader2 className="h-4 w-4 animate-spin" />
        <span>A carregar...</span>
      </div>
    );
  }

  if (session?.user.role !== "ADMIN") {
    return (
      <div className="mx-auto max-w-5xl p-4 sm:p-8">
        <p role="alert" className="text-sm text-red-700">
          Apenas o administrador da empresa pode consultar as referências.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-8">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-neutral-900">
          Referências e descontos
        </h1>
        <p className="mt-2 text-neutral-600">
          Consulte os totais de adesões e o desconto acumulado, sem expor dados individuais das
          empresas.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && !dashboard && (
        <div className="flex items-center gap-2 text-sm text-neutral-600">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>A carregar as referências...</span>
        </div>
      )}

      {dashboard && (
        <>
          <Card>
            <CardHeader>
              <CardTitle>O seu código de referência</CardTitle>
              <CardDescription>
                Partilhe o link: a página explica o teste, as funcionalidades e as condições do
                plano.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center gap-3">
              <code className="rounded-md border bg-neutral-100 px-4 py-2 text-base font-bold tracking-wider text-neutral-900 sm:text-lg">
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
            </CardContent>
          </Card>

          <div className="grid gap-4 sm:grid-cols-3">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-neutral-600">
                  Empresas que usaram o código
                </CardTitle>
              </CardHeader>
              <CardContent className="text-2xl font-bold text-neutral-900">
                {dashboard.referralCount}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-neutral-600">
                  Empresas que aderiram a um plano pago
                </CardTitle>
              </CardHeader>
              <CardContent className="text-2xl font-bold text-neutral-900">
                {dashboard.qualifiedReferralCount}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-neutral-600">
                  Desconto actual
                </CardTitle>
              </CardHeader>
              <CardContent className="flex items-center gap-2 text-2xl font-bold text-neutral-900">
                <Gift className="h-5 w-5 text-blue-600" />
                <span>{dashboard.discountPercentage}%</span>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Como o desconto é calculado</CardTitle>
              <CardDescription>
                O desconto pertence à empresa dona deste código, não à empresa indicada. Cada
                empresa indicada que tiver o primeiro plano normal confirmado acrescenta{" "}
                {dashboard.discountPerPaidCompanyPercentage}%, até ao máximo de{" "}
                {dashboard.maxDiscountPercentage}%. As indicações continuam a contar nas
                renovações.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-sm text-neutral-700">
              <p>Preço normal: {dashboard.planPriceMzn} MT</p>
              <p>
                Desconto acumulado: −{dashboard.discountAmountMzn} MT ({dashboard.discountPercentage}
                %)
              </p>
              <p className="pt-1 text-lg font-bold text-neutral-900">
                Valor do plano com desconto: {dashboard.discountedPriceMzn} MT
              </p>
              <p className="text-xs text-neutral-500">
                Apenas empresas que confirmaram o primeiro plano normal aumentam o desconto; as que
                estão em teste ou ainda não pagaram não contam.
              </p>
            </CardContent>
          </Card>

          <p className="text-sm text-neutral-500">
            Por segurança, são apresentados apenas totais agregados; nomes, datas e estados
            individuais não são partilhados.
          </p>
        </>
      )}
    </div>
  );
}