"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Gift, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useSessionData } from "@/lib/hooks/useSessionData";

type Referral = {
  id: string;
  name: string;
  createdAt: string;
  trialEndsAt: string | null;
  paidUntil: string | null;
  countsForDiscount: boolean;
};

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
  referrals: Referral[];
};

function getReferralStatus(referral: Referral) {
  if (referral.paidUntil) {
    return new Date(referral.paidUntil).getTime() > Date.now()
      ? "Plano pago activo — conta para o desconto"
      : "Plano pago anteriormente — continua a contar";
  }

  if (referral.trialEndsAt && new Date(referral.trialEndsAt).getTime() > Date.now()) {
    return "Em teste — ainda não conta para o desconto";
  }

  return "Ainda sem plano pago — não conta para o desconto";
}

export default function ReferralsPage() {
  const { data: session, isPending: sessionPending } = useSessionData();
  const [dashboard, setDashboard] = useState<ReferralDashboard | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    if (sessionPending || session?.user.role !== "ADMIN") return;

    fetch("/api/referrals")
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Não foi possível carregar as referências.");
        setDashboard(result);
      })
      .catch((fetchError: Error) => setError(fetchError.message));
  }, [session, sessionPending]);

  async function copyReferralCode() {
    if (!dashboard) return;

    try {
      await navigator.clipboard.writeText(dashboard.referralCode);
      setCopied(true);
      setError("");
      window.setTimeout(() => setCopied(false), 2000);
    } catch (copyError) {
      console.error("Erro ao copiar código de referência:", copyError);
      setError("Não foi possível copiar automaticamente. Selecione e copie o código.");
    }
  }

  function getReferralLink() {
    if (!dashboard) return "";
    return `${window.location.origin}/r/${encodeURIComponent(dashboard.referralCode)}`;
  }

  async function copyReferralLink() {
    if (!dashboard) return;

    try {
      await navigator.clipboard.writeText(getReferralLink());
      setCopiedLink(true);
      setError("");
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch (copyError) {
      console.error("Erro ao copiar o link de referência:", copyError);
      setError("Não foi possível copiar automaticamente. Copie o link manualmente.");
    }
  }

  function shareReferralLink() {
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

    window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, "_blank", "noopener,noreferrer");
  }

  if (sessionPending) return <p className="p-8">A carregar...</p>;
  if (session?.user.role !== "ADMIN") {
    return <p className="p-8 text-red-700">Apenas o administrador da empresa pode consultar as referências.</p>;
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-8">
      <div>
        <h1 className="text-3xl font-bold text-neutral-dark">Referências e descontos</h1>
        <p className="mt-2 text-neutral-medium">
          Acompanhe quem usou o código da sua empresa e o desconto acumulado no seu plano.
        </p>
      </div>

      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {!dashboard && !error && <p>A carregar as referências...</p>}
      {dashboard && (
        <>
          <Card>
            <CardHeader>
              <CardTitle>O seu código de referência</CardTitle>
              <CardDescription>
                Partilhe o link: a página explica o teste, as funcionalidades e as condições do plano.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center gap-3">
              <code className="rounded bg-neutral-100 px-4 py-2 text-lg font-bold tracking-wider">
                {dashboard.referralCode}
              </code>
              <Button type="button" variant="outline" onClick={copyReferralCode}>
                {copied ? <Check className="mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />}
                {copied ? "Copiado" : "Copiar código"}
              </Button>
              <Button type="button" onClick={shareReferralLink}>
                <Share2 className="mr-2 h-4 w-4" />Partilhar benefícios no WhatsApp
              </Button>
              <Button type="button" variant="outline" onClick={copyReferralLink}>
                {copiedLink ? <Check className="mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />}
                {copiedLink ? "Link copiado" : "Copiar link"}
              </Button>
            </CardContent>
          </Card>

          <div className="grid gap-4 sm:grid-cols-3">
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-sm">Empresas indicadas</CardTitle></CardHeader>
              <CardContent className="text-2xl font-bold">{dashboard.referralCount}</CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-sm">Indicações com plano pago</CardTitle></CardHeader>
              <CardContent className="text-2xl font-bold">{dashboard.qualifiedReferralCount}</CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-sm">Desconto actual</CardTitle></CardHeader>
              <CardContent className="flex items-center gap-2 text-2xl font-bold">
                <Gift className="h-5 w-5 text-primary" />
                {dashboard.discountPercentage}%
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Como o desconto é calculado</CardTitle>
              <CardDescription>
                O desconto pertence à empresa dona deste código, não à empresa indicada. Cada empresa indicada que tiver o primeiro plano normal confirmado acrescenta{" "}
                {dashboard.discountPerPaidCompanyPercentage}%, até ao máximo de {dashboard.maxDiscountPercentage}%.
                As indicações continuam a contar nas renovações.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              <p>Preço normal: {dashboard.planPriceMzn} MT</p>
              <p>Desconto acumulado: −{dashboard.discountAmountMzn} MT ({dashboard.discountPercentage}%)</p>
              <p className="text-lg font-bold">Valor do plano com desconto: {dashboard.discountedPriceMzn} MT</p>
              <p className="text-sm text-neutral-medium">
                Empresas em período de teste ou sem plano pago confirmado aparecem na lista, mas não aumentam o desconto.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Empresas que usaram o seu código</CardTitle>
              <CardDescription>
                A lista inclui todas as empresas indicadas; apenas as que já tiveram um plano pago confirmado contam para o desconto.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {dashboard.referrals.length === 0 ? (
                <p className="text-sm text-neutral-medium">Ainda não há empresas registadas com o seu código.</p>
              ) : (
                <div className="space-y-4">
                  {dashboard.referrals.map((referral) => (
                    <div key={referral.id} className="flex flex-col justify-between gap-2 border-b pb-4 sm:flex-row">
                      <div>
                        <p className="font-semibold">{referral.name}</p>
                        <p className="text-sm text-neutral-medium">
                          Registada em {new Date(referral.createdAt).toLocaleDateString("pt-MZ")}
                        </p>
                      </div>
                      <div className="text-sm sm:text-right">
                        <p>{getReferralStatus(referral)}</p>
                        {referral.paidUntil && (
                          <p className="text-neutral-medium">
                            Plano válido até {new Date(referral.paidUntil).toLocaleDateString("pt-MZ")}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
