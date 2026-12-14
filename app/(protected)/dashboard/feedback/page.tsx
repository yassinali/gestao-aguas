"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, ChevronLeft, ChevronRight, Loader2, MessageSquare, Star } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

type Feedback = {
  id: string;
  companyId: string;
  companyName: string;
  recipientEmail: string;
  recipientName: string;
  planType: "TRIAL" | "PAID";
  planExpiresAt: string;
  rating: number | null;
  response: string | null;
  submittedAt: string | null;
  emailSentAt: string | null;
  createdAt: string;
};

type Pagination = {
  currentPage: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
};

function formatDate(value: string | null, includeTime = false) {
  if (!value) return "—";
  return new Date(value).toLocaleString("pt-MZ", {
    dateStyle: "medium",
    ...(includeTime ? { timeStyle: "short" as const } : {}),
    timeZone: "Africa/Maputo",
  });
}

export default function SubscriptionFeedbackPage() {
  const [feedback, setFeedback] = useState<Feedback[]>([]);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function loadFeedback() {
      setLoading(true);
      setError("");
      try {
        const response = await fetch(
          `/api/super-admin/subscription-feedback?page=${currentPage}`,
          { signal: controller.signal, cache: "no-store" },
        );
        const result = await response.json();
        if (!response.ok) {
          throw new Error(result.error || "Não foi possível carregar as opiniões.");
        }
        setFeedback(result.feedback);
        setPagination(result.pagination);
        if (result.pagination.currentPage !== currentPage) {
          setCurrentPage(result.pagination.currentPage);
        }
      } catch (loadError) {
        if (!controller.signal.aborted) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Não foi possível carregar as opiniões.",
          );
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void loadFeedback();
    return () => controller.abort();
  }, [currentPage]);

  return (
    <div className="w-full space-y-5 p-4 sm:p-6 lg:p-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">
          Opiniões das empresas
        </h1>
        <p className="mt-1 text-sm text-neutral-500">
          Respostas ao formulário de satisfação, da mais recente à mais antiga.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-800"
        >
          <AlertTriangle className="h-5 w-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {pagination && (
        <p className="text-sm text-neutral-500">
          {pagination.totalCount} opinião(ões) submetida(s)
        </p>
      )}

      <Card className="overflow-hidden">
        {loading ? (
          <CardContent className="flex items-center justify-center gap-2 py-12 text-sm text-neutral-500">
            <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
            A carregar opiniões...
          </CardContent>
        ) : feedback.length === 0 ? (
          <CardContent className="flex flex-col items-center justify-center py-12 text-center text-sm text-neutral-500">
            <MessageSquare className="mb-2 h-9 w-9 text-neutral-300" />
            <p>Ainda não foram submetidas opiniões.</p>
          </CardContent>
        ) : (
          <>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader className="bg-neutral-50">
                  <TableRow>
                    <TableHead className="text-xs uppercase tracking-wide text-neutral-500">
                      Empresa e contacto
                    </TableHead>
                    <TableHead className="text-xs uppercase tracking-wide text-neutral-500">
                      Plano
                    </TableHead>
                    <TableHead className="text-xs uppercase tracking-wide text-neutral-500">
                      Avaliação e opinião
                    </TableHead>
                    <TableHead className="text-xs uppercase tracking-wide text-neutral-500">
                      Datas e encaminhamento
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {feedback.map((item) => (
                    <TableRow key={item.id} className="align-top hover:bg-neutral-50">
                      <TableCell className="min-w-56">
                        <p className="font-medium text-neutral-900">
                          {item.companyName}
                        </p>
                        <p className="mt-1 text-xs text-neutral-600">
                          {item.recipientName}
                        </p>
                        <a
                          href={`mailto:${item.recipientEmail}`}
                          className="text-xs text-primary hover:underline"
                        >
                          {item.recipientEmail}
                        </a>
                        <p className="mt-1 break-all text-[11px] text-neutral-400">
                          ID empresa: {item.companyId}
                        </p>
                      </TableCell>
                      <TableCell className="min-w-40">
                        <Badge variant="outline">
                          {item.planType === "TRIAL"
                            ? "Teste gratuito"
                            : "Plano pago"}
                        </Badge>
                        <p className="mt-2 text-xs text-neutral-600">
                          Término: {formatDate(item.planExpiresAt)}
                        </p>
                      </TableCell>
                      <TableCell className="min-w-64 max-w-xl">
                        <div className="flex items-center gap-1 font-semibold text-amber-700">
                          <Star className="h-4 w-4 fill-current" />
                          {item.rating === null ? "Sem avaliação" : `${item.rating}/5`}
                        </div>
                        <p className="mt-2 whitespace-pre-wrap break-words text-sm text-neutral-700">
                          {item.response || "Sem comentário."}
                        </p>
                      </TableCell>
                      <TableCell className="min-w-52">
                        <p className="text-xs text-neutral-700">
                          <span className="font-medium">Submetida:</span>{" "}
                          {formatDate(item.submittedAt, true)}
                        </p>
                        <p className="mt-1 text-xs text-neutral-500">
                          Convite: {formatDate(item.createdAt, true)}
                        </p>
                        {item.emailSentAt ? (
                          <p className="mt-2 text-xs text-emerald-700">
                            Encaminhada para mozsoftware@gmail.com em{" "}
                            {formatDate(item.emailSentAt, true)}
                          </p>
                        ) : (
                          <Badge
                            variant="outline"
                            className="mt-2 border-amber-300 text-amber-800"
                          >
                            Encaminhamento pendente
                          </Badge>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            {pagination && pagination.totalPages > 1 && (
              <div className="flex flex-col gap-3 border-t px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-neutral-500">
                  A mostrar {(pagination.currentPage - 1) * pagination.pageSize + 1}–
                  {Math.min(
                    pagination.currentPage * pagination.pageSize,
                    pagination.totalCount,
                  )}{" "}
                  de {pagination.totalCount}
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage((page) => page - 1)}
                    disabled={pagination.currentPage <= 1 || loading}
                  >
                    <ChevronLeft className="mr-1 h-4 w-4" />
                    Anterior
                  </Button>
                  <span className="min-w-24 text-center text-xs text-neutral-600">
                    Página {pagination.currentPage} de {pagination.totalPages}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage((page) => page + 1)}
                    disabled={
                      pagination.currentPage >= pagination.totalPages || loading
                    }
                  >
                    Seguinte
                    <ChevronRight className="ml-1 h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </Card>
    </div>
  );
}
