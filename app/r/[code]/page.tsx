import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { CheckCircle2, Droplets, FileText, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { prisma } from "@/lib/prisma";
import { MAX_REFERRAL_DISCOUNT_PERCENTAGE, REFERRAL_DISCOUNT_PER_PAID_COMPANY } from "@/lib/referrals";
import { PLAN_DURATION_DAYS } from "@/lib/subscription";
import { getSignupPlanPricing, getTrialDurationDays } from "@/lib/plan-pricing";

type ReferralPageProps = {
  params: Promise<{ code: string }>;
};

const isReferralCode = (code: string) => /^AGUA-[A-F0-9]{16}$/.test(code);

const getReferringCompany = cache((referralCode: string) =>
  prisma.company.findUnique({
    where: { referralCode },
    select: { id: true, name: true },
  }),
);

function getSiteUrl() {
  const configuredUrl = process.env.NEXT_PUBLIC_BETTER_AUTH_URL || process.env.NEXT_PUBLIC_BETTER_AUTH_URL;
  if (!configuredUrl) return new URL("https://gestao-aguas.vercel.app");
  return new URL(configuredUrl.startsWith("http") ? configuredUrl : `https://${configuredUrl}`);
}

export async function generateMetadata({ params }: ReferralPageProps): Promise<Metadata> {
  const { code } = await params;
  const referralCode = code.toUpperCase();
  if (!isReferralCode(referralCode)) return {};

  const referringCompany = await getReferringCompany(referralCode);
  if (!referringCompany) return {};

  const trialDurationDays = await getTrialDurationDays();
  const title = `${referringCompany.name} convida-o para o AquaFlow — ${trialDurationDays} dias grátis`;
  const description = `Registe a sua empresa através do convite experimente o AquaFlow gratuitamente durante ${trialDurationDays} dias.`;
  const pageUrl = `/r/${referralCode}`;
  const image = "/modern-water-faucet-crystal-water-droplets.jpg";

  return {
    metadataBase: getSiteUrl(),
    title,
    description,
    alternates: { canonical: pageUrl },
    openGraph: {
      type: "website",
      locale: "pt_MZ",
      url: pageUrl,
      siteName: "AquaFlow",
      title,
      description,
      images: [{ url: image, alt: "Água potável AquaFlow" }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [image],
    },
  };
}

export default async function ReferralLandingPage({ params }: ReferralPageProps) {
  const { code } = await params;
  const referralCode = code.toUpperCase();

  if (!isReferralCode(referralCode)) notFound();

  const referringCompany = await getReferringCompany(referralCode);

  if (!referringCompany) notFound();

  const pricing = await getSignupPlanPricing();
  const trialDurationDays = await getTrialDurationDays();
  const signUpUrl = `/auth/sign-up?ref=${encodeURIComponent(referralCode)}`;

  return (
    <main className="min-h-screen bg-neutral-light px-4 py-10 sm:py-16">
      <div className="mx-auto max-w-4xl space-y-8">
        <header className="text-center">
          <Link href="/" className="inline-flex items-center gap-2 text-primary">
            <Droplets className="h-8 w-8" />
            <span className="text-2xl font-bold text-neutral-dark">AquaFlow</span>
          </Link>
          <p className="mt-6 text-sm font-semibold uppercase tracking-wide text-primary">Convite especial</p>
          <h1 className="mt-2 text-3xl font-bold text-neutral-dark sm:text-4xl">
            Simplifique a gestão da sua empresa de água
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-neutral-medium">
            Crie a sua conta através deste convite e experimente o AquaFlow gratuitamente durante{" "}
            {trialDurationDays} dias.
          </p>
        </header>

        <Card>
          <CardHeader>
            <CardTitle>Benefícios ao aderir pelo convite</CardTitle>
            <CardDescription>
              Comece a organizar a operação da sua empresa num só lugar, sem pagar durante o período de teste.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-5 sm:grid-cols-2">
            <div className="flex gap-3">
              <CheckCircle2 className="mt-1 h-5 w-5 shrink-0 text-primary" />
              <div>
                <p className="font-semibold">{trialDurationDays} dias de teste grátis</p>
                <p className="text-sm text-neutral-medium">O teste começa quando criar a sua conta.</p>
              </div>
            </div>
            <div className="flex gap-3">
              <Users className="mt-1 h-5 w-5 shrink-0 text-primary" />
              <div>
                <p className="font-semibold">Gestão de clientes e contadores</p>
                <p className="text-sm text-neutral-medium">Organize os clientes, contratos e contadores da empresa.</p>
              </div>
            </div>
            <div className="flex gap-3">
              <FileText className="mt-1 h-5 w-5 shrink-0 text-primary" />
              <div>
                <p className="font-semibold">Leituras, facturas e pagamentos</p>
                <p className="text-sm text-neutral-medium">Registe leituras e acompanhe a faturação e os pagamentos.</p>
              </div>
            </div>
            <div className="flex gap-3">
              <CheckCircle2 className="mt-1 h-5 w-5 shrink-0 text-primary" />
              <div>
                <p className="font-semibold">Sem pagamento imediato</p>
                <p className="text-sm text-neutral-medium">
                  Só precisa escolher um plano quando terminar o período de teste.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Depois do período de teste</CardTitle>
            <CardDescription>
              O plano custa {pricing.planPriceMzn} MT por {PLAN_DURATION_DAYS} dias.
              {pricing.promoPriceMzn !== null &&
                ` Restam ${pricing.promoRegistrationsRemaining} preços promocionais de ${pricing.promoPriceMzn} MT até ${new Date(pricing.promoEndsAt!).toLocaleDateString("pt-MZ", { timeZone: "Africa/Maputo" })}.`}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm text-neutral-medium">
            <p><strong className="text-neutral-dark">e-Mola:</strong> 872366292</p>
            <p><strong className="text-neutral-dark">M-Pesa:</strong> 845374723</p>
            <p>Envie o comprovativo pelo WhatsApp para 872366292.</p>
            <p className="pt-2">
              A empresa que partilhou o convite pode receber {REFERRAL_DISCOUNT_PER_PAID_COMPANY}% de desconto por cada
              empresa indicada que confirme o primeiro plano normal, até ao máximo de{" "}
              {MAX_REFERRAL_DISCOUNT_PERCENTAGE}%. Esse desconto pertence à empresa que indicou; não é um desconto
              automático no plano da nova empresa.
            </p>
          </CardContent>
        </Card>

        <div className="space-y-3 text-center">
          <Button asChild size="lg">
            <Link href={signUpUrl}>Criar conta e começar o teste grátis</Link>
          </Button>
          <p className="text-xs text-neutral-medium">
            O código de convite será aplicado automaticamente durante o registo da empresa.
          </p>
        </div>
      </div>
    </main>
  );
}
