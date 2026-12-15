"use client";

import type React from "react";
import { redirect, usePathname } from "next/navigation";
import { Sidebar } from "@/components/dashboard/sidebar";
import { Header } from "@/components/dashboard/header";
import { useSessionData } from "@/lib/hooks/useSessionData";
import { isSuperAdminEmail } from "@/lib/super-admin";
import { SuperAdminWorkspace } from "@/components/dashboard/super-admin-workspace";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { AlertTriangle } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

type SubscriptionNotice = {
  active: boolean;
  requiresOnboarding: boolean;
  expiresAt: string | null;
  deletionAt: string | null;
  settingsOnboardingCompleted: boolean;
  contactCorrectionRequired: boolean;
  contactCorrectionDeadline: string | null;
};

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { data: session, isPending } = useSessionData();
  const pathname = usePathname();
  const [subscription, setSubscription] = useState<SubscriptionNotice | null>(null);
  const [isSubscriptionLoading, setIsSubscriptionLoading] = useState(true);

  useEffect(() => {
    if (!session) return;
    let active = true;
    const loadSubscription = async () => {
      try {
        const response = await fetch("/api/subscription");
        if (!response.ok) throw new Error("Não foi possível consultar o plano.");
        const result = await response.json();
        if (active) setSubscription(result);
      } catch (error) {
        console.error("Erro ao consultar o plano:", error);
      } finally {
        if (active) setIsSubscriptionLoading(false);
      }
    };

    loadSubscription();
    window.addEventListener("company-contact-updated", loadSubscription);
    return () => {
      active = false;
      window.removeEventListener("company-contact-updated", loadSubscription);
    };
  }, [session]);

  if (isPending) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-neutral-medium">Loading…</div>
      </div>
    );
  }

  if (!session) {
    redirect(`/auth/sign-in?callbackURL=${encodeURIComponent(pathname)}`);
  }

  const isSuperAdmin = isSuperAdminEmail(session.user.email);
  const isSuperAdminTicketArea =
    pathname === "/dashboard/ticket-management" ||
    pathname.startsWith("/dashboard/ticket-management/");
  if (!isSuperAdmin && isSuperAdminTicketArea) {
    redirect(pathname.replace("/dashboard/ticket-management", "/dashboard/tickets"));
  }
  if (pathname.startsWith("/dashboard/marketing") && !isSuperAdmin) {
    redirect("/dashboard");
  }
  if (pathname.startsWith("/dashboard/pricing") && !isSuperAdmin) {
    redirect("/dashboard");
  }
  if (pathname.startsWith("/dashboard/auth-settings") && !isSuperAdmin) {
    redirect("/dashboard");
  }
  if (pathname.startsWith("/dashboard/feedback") && !isSuperAdmin) {
    redirect("/dashboard");
  }
  const companyContactInvalid =
    subscription?.contactCorrectionRequired === true;
  const contactCorrectionRequired =
    !isSuperAdmin && companyContactInvalid;
  const isContactCorrectionAllowed =
    pathname === "/dashboard/company" || pathname.startsWith("/dashboard/tickets");

  if (!session.user.companyId && !isSuperAdmin) {
    redirect("/onboarding");
  }
  if (
    !isSuperAdmin &&
    subscription?.settingsOnboardingCompleted === false
  ) {
    redirect("/onboarding");
  }
  const userForHeader = {
    name: session.user.name,
    email: session.user.email,
    image: session.user.image ?? undefined,
  };

  return (
    <div className="flex h-dvh bg-neutral-light">
      <Sidebar userRole={isSuperAdmin ? "ADMIN" : session.user.role} isSuperAdmin={isSuperAdmin} className="hidden shrink-0 md:flex" />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <Header user={userForHeader} userRole={isSuperAdmin ? "ADMIN" : session.user.role} isSuperAdmin={isSuperAdmin} />
        {subscription && !subscription.active && !subscription.requiresOnboarding && (
          <Alert className="flex items-start gap-3 rounded-none border-x-0 border-t-0 border-amber-300 bg-amber-50 px-4 text-amber-950 sm:px-8">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <strong className="text-sm">Acesso em modo de leitura</strong>
                <Badge
                  variant="outline"
                  className="border-amber-500 bg-amber-100 text-amber-950"
                >
                  Plano expirado
                </Badge>
              </div>
              <AlertDescription className="space-y-1 text-amber-900">
                <p>
                  Enquanto o plano estiver expirado, os dados podem ser consultados em modo de leitura, mas não será possível registar leituras, facturas ou alterações.
                </p>
                {subscription.deletionAt && (
                  <p>
                    Os dados da empresa ficam disponíveis até{" "}
                    <strong>
                      {new Date(subscription.deletionAt).toLocaleString("pt-MZ", {
                        dateStyle: "long",
                        timeStyle: "short",
                        timeZone: "Africa/Maputo",
                      })}
                    </strong>
                    ; depois, a conta e os dados associados serão eliminados permanentemente.
                  </p>
                )}
              </AlertDescription>
              <Link
                href="/dashboard/plan"
                className="w-fit text-sm font-semibold text-amber-950 underline"
              >
                Ver plano e renovar
              </Link>
            </div>
          </Alert>
        )}
        {companyContactInvalid && (
          <div role="alert" className="space-y-2 bg-red-50 px-4 py-3 text-sm text-red-900 sm:px-8">
            <p>
              O NUIT ou telefone da empresa é inválido. Corrija os dados até{" "}
              {subscription.contactCorrectionDeadline
                ? new Date(subscription.contactCorrectionDeadline).toLocaleString("pt-MZ")
                : "ao fim de 3 dias"}{" "}
              para evitar a eliminação da empresa e dos dados associados.
            </p>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              <Link href="/dashboard/company" className="font-semibold underline">
                Corrigir agora
              </Link>
              <Link href="/dashboard/tickets/new" className="font-semibold underline">
                Contactar o suporte
              </Link>
              <a
                href="https://wa.me/258841464629"
                target="_blank"
                rel="noreferrer"
                className="font-semibold underline"
              >
                WhatsApp: 841464629
              </a>
            </div>
          </div>
        )}
        <main className="min-h-0 flex-1 overflow-auto">
          {!isSuperAdmin && isSubscriptionLoading ? (
            <p className="p-8">A verificar os dados da empresa...</p>
          ) : contactCorrectionRequired && !isContactCorrectionAllowed ? (
            <div className="space-y-3 p-8">
              <h1 className="text-xl font-semibold">Acesso temporariamente bloqueado</h1>
              <p>Corrija o NUIT e o telefone da empresa para voltar a utilizar o sistema.</p>
              <Link href="/dashboard/company" className="font-semibold underline">
                Abrir configurações da empresa
              </Link>
            </div>
          ) : isSuperAdmin ? (
            <SuperAdminWorkspace>{children}</SuperAdminWorkspace>
          ) : (
            children
          )}
        </main>
      </div>
    </div>
  );
}
