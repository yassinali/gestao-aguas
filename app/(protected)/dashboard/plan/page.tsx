"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type PlanStatus = {
  active: boolean;
  requiresOnboarding: boolean;
  expiresAt: string | null;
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

  useEffect(() => {
    fetch("/api/subscription")
      .then(async (response) => {
        if (!response.ok) throw new Error("Não foi possível carregar o estado do plano.");
        setPlan(await response.json());
      })
      .catch((fetchError: Error) => setError(fetchError.message));
  }, []);

  const daysLeft = plan?.expiresAt
    ? Math.max(0, Math.ceil((new Date(plan.expiresAt).getTime() - Date.now()) / 86400000))
    : null;
  const payableAmount = plan?.discountedPriceMzn ?? plan?.planPriceMzn ?? 600;
  const discountMessage = plan?.discountPercentage
    ? ` Desconto de ${plan.discountPercentage}% já aplicado.`
    : "";
  const paymentMessage = encodeURIComponent(
    `Olá, pretendo activar/renovar o plano AquaFlow. Valor a pagar: ${payableAmount} MT.${discountMessage} Segue o comprovativo do pagamento.`,
  );
  const whatsappUrl = `https://wa.me/258872366292?text=${paymentMessage}`;

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-4 sm:p-8">
      <div>
        <h1 className="text-3xl font-bold text-neutral-dark">Plano e pagamento</h1>
        <p className="mt-2 text-neutral-medium">Consulte o período de teste e as instruções para renovar o acesso.</p>
      </div>

      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {!plan && !error && <p>A carregar o plano...</p>}
      {plan && (
        <>
          <Card>
            <CardHeader>
              <CardTitle>{plan.active ? "Acesso activo" : "Plano expirado"}</CardTitle>
              <CardDescription>{plan.companyName}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              <p>{plan.expiresAt
                ? `Válido até ${new Date(plan.expiresAt).toLocaleDateString("pt-MZ")}`
                : "Acesso sem data de expiração configurada."}</p>
              {daysLeft !== null && <p>{daysLeft} dia(s) restantes</p>}
              <p>Teste grátis: {plan.trialDurationDays} dias</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Plano mensal — {plan.planPriceMzn} MT</CardTitle>
              <CardDescription>Renovação por {plan.planDurationDays} dias após confirmação do pagamento.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {plan.discountedPriceMzn !== undefined && (
                <div className="rounded-lg bg-primary/5 p-3">
                  <p>{plan.qualifiedReferralCount} indicação(ões) com plano pago confirmado</p>
                  <p>Desconto actual: {plan.discountPercentage}% (−{plan.discountAmountMzn} MT)</p>
                  <p className="font-semibold">Valor a pagar: {plan.discountedPriceMzn} MT</p>
                  <Link href="/dashboard/referrals" className="text-sm font-semibold text-primary underline">
                    Consultar referências e descontos
                  </Link>
                </div>
              )}
              <p><strong>e-Mola:</strong> 872366292</p>
              <p><strong>M-Pesa:</strong> 845374723</p>
              <p>Depois de pagar {payableAmount} MT, envie o comprovativo pelo WhatsApp para <strong>872366292</strong>.</p>
              <Button asChild>
                <a href={whatsappUrl} target="_blank" rel="noreferrer">Enviar comprovativo no WhatsApp</a>
              </Button>
            </CardContent>
          </Card>

          {!plan.active && (
            <p className="text-sm text-neutral-medium">
              Enquanto o plano estiver expirado, os dados podem ser consultados, mas não será possível efectuar alterações.
            </p>
          )}
          {plan.requiresOnboarding && (
            <Button asChild variant="outline"><Link href="/onboarding">Concluir registo da empresa</Link></Button>
          )}
        </>
      )}
    </div>
  );
}
