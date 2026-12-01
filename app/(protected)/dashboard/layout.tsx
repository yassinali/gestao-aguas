"use client";

import type React from "react";
import { redirect, usePathname } from "next/navigation";
import { Sidebar } from "@/components/dashboard/sidebar";
import { Header } from "@/components/dashboard/header";
import { useSessionData } from "@/lib/hooks/useSessionData";
import { isSuperAdminEmail } from "@/lib/super-admin";
import { SuperAdminWorkspace } from "@/components/dashboard/super-admin-workspace";
import Link from "next/link";
import { useEffect, useState } from "react";

type SubscriptionNotice = {
  active: boolean;
  requiresOnboarding: boolean;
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
  const isUserTicketArea =
    pathname === "/dashboard/tickets" || pathname.startsWith("/dashboard/tickets/");
  const isSuperAdminTicketArea =
    pathname === "/dashboard/ticket-management" ||
    pathname.startsWith("/dashboard/ticket-management/");
  if (isSuperAdmin && isUserTicketArea) {
    redirect(
      pathname === "/dashboard/tickets/new"
        ? "/dashboard/ticket-management"
        : pathname.replace("/dashboard/tickets", "/dashboard/ticket-management"),
    );
  }
  if (!isSuperAdmin && isSuperAdminTicketArea) {
    redirect(pathname.replace("/dashboard/ticket-management", "/dashboard/tickets"));
  }
  if (pathname.startsWith("/dashboard/marketing") && !isSuperAdmin) {
    redirect("/dashboard");
  }
  if (pathname.startsWith("/dashboard/auth-settings") && !isSuperAdmin) {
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
        {!isSuperAdmin && subscription && !subscription.active && !subscription.requiresOnboarding && (
          <div className="flex items-center justify-between gap-3 bg-amber-50 px-4 py-3 text-sm text-amber-900 sm:px-8">
            <span>Plano expirado: acesso apenas para consulta.</span>
            <Link href="/dashboard/plan" className="shrink-0 font-semibold underline">
              Ver plano
            </Link>
          </div>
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
