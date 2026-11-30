"use client";

import type React from "react";
import { redirect } from "next/navigation";
import { Sidebar } from "@/components/dashboard/sidebar";
import { Header } from "@/components/dashboard/header";
import { useSessionData } from "@/lib/hooks/useSessionData";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { data: session, isPending } = useSessionData();

  if (isPending) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-neutral-medium">Loading…</div>
      </div>
    );
  }

  if (!session) {
    redirect("/auth/sign-in");
  }

  const userForHeader = {
    name: session.user.name,
    email: session.user.email,
    image: session.user.image ?? undefined,
  };

  return (
    <div className="flex h-dvh bg-neutral-light">
      <Sidebar userRole={session.user.role} className="hidden shrink-0 md:flex" />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <Header user={userForHeader} userRole={session.user.role} />
        <main className="min-h-0 flex-1 overflow-auto">{children}</main>
      </div>
    </div>
  );
}
