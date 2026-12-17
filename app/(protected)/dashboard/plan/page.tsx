"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowUpRight,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Gift,
  MessageCircle,
  ShieldAlert,
  Smartphone,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type PlanStatus = {
  active: boolean;
  requiresOnboarding: boolean;
  expiresAt: string | null;
  planType: "trial" | "paid" | "unlimited" | null;
  companyName: string | null;
  trialDurationDays: number;
  planDurationDays: number;
  planPriceMzn: number;
  qualifiedReferralCount?: number;
  discountPercentage?: number;
  discountAmountMzn?: number;
  discountedPriceMzn?: number;
};

export default function PlanPage() {
  const [plan, setPlan] = useState<PlanStatus | null>(null);
  const [error, setError] = useState("");
  const [copiedField, setCopiedField] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/subscription")
      .then(async (response) => {
        if (!response.ok) throw new Error("Não foi possível carregar o estado do plano.");
        setPlan(await response.json());
      })
      .catch((fetchError: Error) => setError(fetchError.message));
  }, []);

  const handleCopy = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(label);
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      // Fallback silencioso caso o navegador bloqueie a área de transferência
    }
  };

  const daysLeft = plan?.expiresAt
    ? Math.max(0, Math.ceil((new Date(plan.expiresAt).getTime() - Date.now()) / 86400000))
    : null;

  const totalCycleDays = plan
    ? Math.max(plan.planDurationDays || 30, plan.trialDurationDays || 15)
    : 30;
  const progressPercentage =
    daysLeft !== null ? Math.min(100, Math.max(5, Math.round((daysLeft / totalCycleDays) * 100))) : 100;

  const payableAmount = plan?.discountedPriceMzn ?? plan?.planPriceMzn ?? 0;
  const hasDiscount = Boolean(plan?.discountPercentage && plan.discountPercentage > 0);
  const discountMessage = hasDiscount
    ? ` Desconto de ${plan?.discountPercentage}% já aplicado.`
    : "";

  const paymentMessage = encodeURIComponent(
    `Olá, pretendo activar/renovar o plano AquaFlow${
      plan?.companyName ? ` (${plan.companyName})` : ""
    }. Valor a pagar: ${payableAmount} MT.${discountMessage} Segue o comprovativo do pagamento.`
  );
  const whatsappUrl = `https://wa.me/258872366292?text=${paymentMessage}`;

  return (
    <div className="w-full space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Plano e pagamento
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Consulte o estado da subscrição, descontos por indicação e instruções para renovação.
          </p>
        </div>

        {plan?.requiresOnboarding && (
          <Button asChild variant="outline" className="w-fit border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100">
            <Link href="/onboarding">
              <AlertCircle className="mr-2 h-4 w-4" />
              Concluir registo da empresa
            </Link>
          </Button>
        )}
      </div>

      {/* Erro */}
      {error && (
        <div
          role="alert"
          className="flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          <ShieldAlert className="h-5 w-5 shrink-0 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      {/* Skeleton de carregamento */}
      {!plan && !error && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white lg:col-span-5" />
          <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white lg:col-span-7" />
        </div>
      )}

      {/* Conteúdo principal em 2 colunas */}
      {plan && (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          {/* Coluna Esquerda: Estado da Subscrição */}
          <div className="space-y-6 lg:col-span-5">
            <Card className="border-slate-200/80 shadow-sm">
              <CardHeader className="pb-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <CardTitle className="text-lg text-slate-900">
                      {plan.active ? "Acesso activo" : "Plano expirado"}
                    </CardTitle>
                    <CardDescription className="mt-1 font-medium uppercase tracking-wide text-slate-500">
                      {plan.companyName || "Empresa sem nome definido"}
                    </CardDescription>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                      plan.active
                        ? "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20"
                        : "bg-red-50 text-red-700 ring-1 ring-inset ring-red-600/20"
                    }`}
                  >
                    {plan.active ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Activo
                      </>
                    ) : (
                      <>
                        <ShieldAlert className="h-3.5 w-3.5" />
                        Expirado
                      </>
                    )}
                  </span>
                </div>
              </CardHeader>

              <CardContent className="space-y-5">
                {/* Destaque dos dias restantes */}
                <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-4">
                  <div className="flex items-baseline justify-between">
                    <span className="text-sm font-medium text-slate-600">Tempo restante</span>
                    <span className="text-2xl font-bold text-slate-900">
                      {daysLeft !== null ? `${daysLeft} dia(s)` : "Ilimitado"}
                    </span>
                  </div>

                  {daysLeft !== null && (
                    <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                      <div
                        className={`h-full rounded-full transition-all ${
                          daysLeft <= 3 ? "bg-amber-500" : "bg-[#0099e5]"
                        }`}
                        style={{ width: `${progressPercentage}%` }}
                      />
                    </div>
                  )}
                </div>

                {/* Detalhes */}
                <div className="space-y-3 text-sm">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <span className="flex items-center gap-2 text-slate-600">
                      <Calendar className="h-4 w-4 text-slate-400" />
                      Validade do acesso
                    </span>
                    <span className="font-semibold text-slate-900">
                      {plan.expiresAt
                        ? new Date(plan.expiresAt).toLocaleDateString("pt-MZ")
                        : "Sem expiração"}
                    </span>
                  </div>

                  {plan.planType !== "unlimited" && plan.planType !== null && (
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-2 text-slate-600">
                        <Clock className="h-4 w-4 text-slate-400" />
                        {plan.planType === "trial" ? "Período de teste grátis" : "Duração do plano pago"}
                      </span>
                      <span className="font-semibold text-slate-900">
                        {plan.planType === "trial"
                          ? `${plan.trialDurationDays} dias`
                          : `${plan.planDurationDays} dias`}
                      </span>
                    </div>
                  )}
                </div>

                {!plan.active && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs leading-relaxed text-amber-900">
                    Enquanto o plano estiver expirado, os dados podem ser consultados em modo de leitura, mas não será possível registar leituras, facturas ou alterações.
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Coluna Direita: Plano Mensal e Pagamento */}
          <div className="lg:col-span-7">
            <Card className="border-slate-200/80 shadow-sm">
              <CardHeader className="border-b border-slate-100 pb-5">
                <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                  <div>
                    <CardTitle className="text-lg text-slate-900">
                      Plano mensal — {plan.planPriceMzn} MT
                    </CardTitle>
                    <CardDescription className="mt-1">
                      Renovação válida por {plan.planDurationDays} dias após confirmação do pagamento.
                    </CardDescription>
                  </div>

                  <div className="text-left sm:text-right">
                    <span className="text-xs font-medium uppercase tracking-wider text-slate-400">
                      Total a pagar
                    </span>
                    <div className="text-2xl font-bold text-[#0099e5]">{payableAmount} MT</div>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="space-y-5 pt-5">
                {/* Bloco de Referências e Descontos */}
                {plan.discountedPriceMzn !== undefined && (
                  <div className="flex flex-col justify-between gap-4 rounded-xl border border-sky-100 bg-sky-50/70 p-4 sm:flex-row sm:items-center">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                        <Gift className="h-4 w-4 text-[#0099e5]" />
                        <span>
                          {plan.qualifiedReferralCount ?? 0} indicação(ões) com plano pago confirmado
                        </span>
                      </div>
                      <p className="text-sm text-slate-600">
                        Desconto actual:{" "}
                        <strong className="text-slate-900">
                          {plan.discountPercentage ?? 0}% (−{plan.discountAmountMzn ?? 0} MT)
                        </strong>
                      </p>
                    </div>

                    <Link
                      href="/dashboard/referrals"
                      className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-[#0099e5] hover:underline"
                    >
                      Gerir referências
                      <ArrowUpRight className="h-4 w-4" />
                    </Link>
                  </div>
                )}

                {/* Contas Móveis lado a lado */}
                <div>
                  <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Contas para transferência móvel
                  </p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {/* e-Mola */}
                    <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-orange-100 text-orange-600">
                          <Smartphone className="h-4 w-4" />
                        </div>
                        <div>
                          <p className="text-xs font-medium text-slate-500">e-Mola (Movitel)</p>
                          <p className="font-mono text-base font-bold text-slate-900">872366292</p>
                        </div>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleCopy("emola", "872366292")}
                        className="h-8 px-2.5 text-slate-600 hover:text-slate-900"
                        title="Copiar número e-Mola"
                      >
                        {copiedField === "emola" ? (
                          <Check className="h-4 w-4 text-emerald-600" />
                        ) : (
                          <Copy className="h-4 w-4" />
                        )}
                      </Button>
                    </div>

                    {/* M-Pesa */}
                    <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-red-100 text-red-600">
                          <Smartphone className="h-4 w-4" />
                        </div>
                        <div>
                          <p className="text-xs font-medium text-slate-500">M-Pesa (Vodacom)</p>
                          <p className="font-mono text-base font-bold text-slate-900">845374723</p>
                        </div>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleCopy("mpesa", "845374723")}
                        className="h-8 px-2.5 text-slate-600 hover:text-slate-900"
                        title="Copiar número M-Pesa"
                      >
                        {copiedField === "mpesa" ? (
                          <Check className="h-4 w-4 text-emerald-600" />
                        ) : (
                          <Copy className="h-4 w-4" />
                        )}
                      </Button>
                    </div>
                  </div>
                </div>

                {/* Instrução e CTA WhatsApp */}
                <div className="flex flex-col justify-between gap-4 border-t border-slate-100 pt-4 sm:flex-row sm:items-center">
                  <p className="text-sm text-slate-600">
                    Após transferir <strong className="text-slate-900">{payableAmount} MT</strong>, envie o comprovativo para{" "}
                    <strong className="text-slate-900">872366292</strong>.
                  </p>

                  <Button
                    asChild
                    className="shrink-0 bg-[#0099e5] text-white hover:bg-[#0082c4]"
                  >
                    <a href={whatsappUrl} target="_blank" rel="noreferrer">
                      <MessageCircle className="mr-2 h-4 w-4" />
                      Enviar comprovativo no WhatsApp
                    </a>
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}