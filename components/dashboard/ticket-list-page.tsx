"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { LifeBuoy, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { isSuperAdminEmail } from "@/lib/super-admin";
import { useSessionData } from "@/lib/hooks/useSessionData";

type TicketSummary = {
  id: string;
  title: string;
  status: "OPEN" | "CLOSED";
  createdAt: string;
  updatedAt: string;
  closedAt: string | null;
  createdBy: {
    name: string;
    email?: string;
    companyName: string | null;
  };
  latestMessage: { content: string; createdAt: string } | null;
};

export function TicketListPage({ isSuperAdminArea }: { isSuperAdminArea: boolean }) {
  const { data: session, isPending: sessionPending } = useSessionData();
  const [tickets, setTickets] = useState<TicketSummary[]>([]);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const isSuperAdmin = isSuperAdminEmail(session?.user?.email);

  useEffect(() => {
    if (sessionPending || !session) return;

    const scope = !isSuperAdminArea && isSuperAdmin ? "?scope=mine" : "";
    fetch(`/api/tickets${scope}`)
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Não foi possível carregar os tickets.");
        setTickets(result.tickets);
      })
      .catch((fetchError: Error) => setError(fetchError.message))
      .finally(() => setIsLoading(false));
  }, [session, sessionPending, isSuperAdmin, isSuperAdminArea]);

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-neutral-dark">
            {isSuperAdminArea ? "Gestão de tickets" : "Suporte"}
          </h1>
          <p className="mt-2 text-neutral-medium">
            {isSuperAdminArea
              ? "Responda aos utilizadores e acompanhe os pedidos de suporte."
              : "Envie um pedido e acompanhe as respostas da equipa de suporte."}
          </p>
        </div>
        {!isSuperAdminArea && isSuperAdmin && (
          <p className="w-full rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-900">
            Área de teste do suporte: os pedidos criados aqui ficam associados à conta super admin.
          </p>
        )}
        {!isSuperAdminArea && (
          <Button asChild>
            <Link href="/dashboard/tickets/new"><Plus className="mr-2 h-4 w-4" />Contactar o suporte</Link>
          </Button>
        )}
      </div>

      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {isLoading ? (
        <p>A carregar tickets...</p>
      ) : tickets.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
            <LifeBuoy className="h-10 w-10 text-primary" />
            <p className="font-medium">Ainda não há tickets.</p>
            <p className="text-sm text-neutral-medium">
              {isSuperAdminArea
                ? "Os pedidos de suporte enviados pelos utilizadores aparecerão aqui."
                : "Ainda não enviou nenhum pedido ao suporte. Use o botão acima para contactar a equipa."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {tickets.map((ticket) => (
            <Link
              key={ticket.id}
              href={`${isSuperAdminArea ? "/dashboard/ticket-management" : "/dashboard/tickets"}/${ticket.id}`}
              className="block"
            >
              <Card className="transition-colors hover:border-primary/50">
                <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
                  <div className="space-y-1">
                    <CardTitle className="text-lg">{ticket.title}</CardTitle>
                    <p className="text-sm text-neutral-medium">
                      Ticket {ticket.id.slice(-8).toUpperCase()} · {isSuperAdminArea ? ticket.createdBy.name : "Criado por si"}
                      {isSuperAdminArea && ticket.createdBy.companyName ? ` · ${ticket.createdBy.companyName}` : ""}
                    </p>
                  </div>
                  <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${
                    ticket.status === "OPEN" ? "bg-green-100 text-green-800" : "bg-neutral-100 text-neutral-700"
                  }`}>
                    {ticket.status === "OPEN" ? "Aberto" : "Encerrado"}
                  </span>
                </CardHeader>
                <CardContent>
                  <p className="line-clamp-2 text-sm text-neutral-medium">
                    {ticket.latestMessage?.content || "Mensagem com imagem anexada"}
                  </p>
                  <p className="mt-2 text-xs text-neutral-medium">
                    Última actividade: {new Date(ticket.updatedAt).toLocaleString("pt-MZ")}
                  </p>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
