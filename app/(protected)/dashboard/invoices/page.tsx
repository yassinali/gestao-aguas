"use client";

import { useState, useEffect, useCallback } from "react";
import { toast } from "sonner";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FileText, ChevronLeft, ChevronRight } from "lucide-react";
import { useSessionData } from "@/lib/hooks/useSessionData";
import { InvoicePDFButton } from "@/components/invoice-pdf-button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface Invoice {
  id: string;
  invoiceNumber: string;
  contract: { client:{name: string} };
  consumption: number;
  billedConsumption: number;
  estimatedConsumptionApplied: number;
  consumptionCreditApplied: number;
  consumptionCreditRemaining: number;
  reconciledEstimates: {
    estimatedConsumption: number | string;
    estimatedInvoice: { invoiceNumber: string };
  }[];
  totalAmount: number;
  lateFeeAmount: number;
  isEstimated: boolean;
  remainingAmount: number;
  dueDate: string;
  status: string;
  isOverdue: boolean;
}

interface PaginationData {
  currentPage: number;
  totalPages: number;
  totalCount: number;
  limit: number;
}

interface InvoiceSummary {
  total: number;
  pending: number;
  paid: number;
  overdue: number;
}

interface AutomaticInvoicePreview {
  month: string;
  monthLabel: string;
  readingsAvailable: number;
  readingsToInvoice: number;
  initialReadingsAvailable: number;
  metersWithoutReadings: number;
  alreadyInvoiced: number;
}

export default function InvoicesHistoryPage() {
  const { data: session } = useSessionData();
  const canViewInvoices =
    session?.user.role === "ADMIN" || session?.user.role === "CASHIER";
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("UNPAID");
  const [currentPage, setCurrentPage] = useState(1);
  const [pagination, setPagination] = useState<PaginationData | null>(null);
  const [summary, setSummary] = useState<InvoiceSummary | null>(null);
  const [invoicePreview, setInvoicePreview] =
    useState<AutomaticInvoicePreview | null>(null);
  const [isPreviewingInvoices, setIsPreviewingInvoices] = useState(false);
  const [isGeneratingInvoices, setIsGeneratingInvoices] = useState(false);
  const [isInvoiceDialogOpen, setIsInvoiceDialogOpen] = useState(false);

  const fetchInvoices = useCallback(async () => {
    if (!canViewInvoices) return;

    setIsLoading(true);
    try {
      const response = await fetch(
        `/api/admin/invoices/list?status=${statusFilter}&page=${currentPage}`,
      );
      if (response.ok) {
        const data = await response.json();
        setInvoices(data.invoices || []);
        setPagination(data.pagination);
        setSummary(data.summary);
      } else {
        toast.error("Erro ao carregar facturas");
      }
    } catch (error) {
      console.error("Error fetching invoices:", error);
      toast.error("Erro ao carregar facturas");
    } finally {
      setIsLoading(false);
    }
  }, [canViewInvoices, statusFilter, currentPage]);

  useEffect(() => {
    void fetchInvoices();
  }, [fetchInvoices]);

  const handlePrepareAutomaticInvoices = async () => {
    setIsPreviewingInvoices(true);
    try {
      const response = await fetch("/api/admin/invoices/automatic", {
        cache: "no-store",
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Não foi possível verificar as leituras.");
      }

      setInvoicePreview(data);
      if (data.readingsToInvoice === 0 && data.metersWithoutReadings === 0) {
        toast("Não há facturas por gerar para o mês actual.");
        return;
      }
      setIsInvoiceDialogOpen(true);
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Não foi possível verificar as leituras.",
      );
    } finally {
      setIsPreviewingInvoices(false);
    }
  };

  const handleGenerateAutomaticInvoices = async (
    includeWithoutReadings: boolean,
  ) => {
    setIsGeneratingInvoices(true);
    try {
      const response = await fetch("/api/admin/invoices/automatic", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ includeWithoutReadings }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Não foi possível gerar as facturas.");
      }

      const summary = [
        `${data.readingsInvoiced} factura(s) de leituras`,
        `${data.estimatesCreated} estimativa(s)`,
      ].join("; ");
      toast.success(`Facturação concluída: ${summary}.`);
      setIsInvoiceDialogOpen(false);
      await fetchInvoices();
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Não foi possível gerar as facturas.",
      );
    } finally {
      setIsGeneratingInvoices(false);
    }
  };

  const getStatusColor = (status: string, isOverdue: boolean) => {
    if (isOverdue) return "bg-red-100 text-red-800";
    if (status === "PAID") return "bg-green-100 text-green-800";
    if (status === "PENDING") return "bg-yellow-100 text-yellow-800";
    return "bg-gray-100 text-gray-800";
  };

  const getStatusLabel = (status: string, isOverdue: boolean) => {
    if (isOverdue) return "ATRASADA";
    return status;
  };

  const stats = {
    total: summary?.total ?? 0,
    pending: summary?.pending ?? 0,
    paid: summary?.paid ?? 0,
    overdue: summary?.overdue ?? 0,
  };

  const handleNextPage = () => {
    if (pagination && currentPage < pagination.totalPages) {
      setCurrentPage(currentPage + 1);
    }
  };

  const handlePreviousPage = () => {
    if (currentPage > 1) {
      setCurrentPage(currentPage - 1);
    }
  };

  return (
    <div className="p-8 space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold text-neutral-dark flex items-center gap-2">
            <FileText className="w-8 h-8 text-primary" />
            Histórico de Facturas
          </h1>
          <p className="mt-2">Consulte todas as facturas geradas</p>
        </div>
        {(session?.user.role === "ADMIN" || session?.user.role === "CASHIER") && (
          <Button
            onClick={handlePrepareAutomaticInvoices}
            disabled={isPreviewingInvoices || isGeneratingInvoices}
          >
            {isPreviewingInvoices ? "A verificar leituras..." : "Facturação automática"}
          </Button>
        )}
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Total</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.total}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Pendentes</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-yellow-600">
              {stats.pending}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Pagas</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-600">
              {stats.paid}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Atrasadas</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-red-600">
              {stats.overdue}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filter */}
      <div className="flex gap-4">
        <div className="w-48">
          <Select
            value={statusFilter}
            onValueChange={(value) => {
              setStatusFilter(value);
              setCurrentPage(1);
            }}
          >
            <SelectTrigger>
              <SelectValue placeholder="Filtrar por estado..." />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="UNPAID">Por pagar</SelectItem>
              <SelectItem value="ALL">Todas</SelectItem>
              <SelectItem value="PENDING">Pendentes</SelectItem>
              <SelectItem value="PAID">Pagas</SelectItem>
              <SelectItem value="OVERDUE">Atrasadas</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Invoices Table */}
      <Card>
        <CardHeader>
          <CardTitle>
            {statusFilter === "UNPAID" ? "Facturas por pagar" : "Todas as Facturas"}
          </CardTitle>
          <CardDescription>
            {statusFilter === "UNPAID"
              ? "Facturas geradas que ainda não foram pagas, incluindo as atrasadas."
              : "Lista completa de facturas geradas"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="text-center py-8">Carregando facturas...</div>
          ) : invoices.length === 0 ? (
            <div className="text-center py-8">
              {statusFilter === "UNPAID"
                ? "Não há facturas por pagar nesta empresa."
                : "Nenhuma factura encontrada"}
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Nº Factura</TableHead>
                      <TableHead>Cliente</TableHead>
                      <TableHead>Consumo (m³)</TableHead>
                      <TableHead>Valor (MT)</TableHead>
                      <TableHead>Devendo (MT)</TableHead>
                      <TableHead>Vencimento</TableHead>
                      <TableHead>Estado</TableHead>
                      <TableHead className="text-right">Ações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {invoices.map((invoice) => (
                      <TableRow
                        key={invoice.id}
                        className={invoice.isOverdue ? "bg-red-50" : ""}
                      >
                        <TableCell className="font-medium">
                          <div className="flex flex-wrap items-center gap-2">
                            {invoice.invoiceNumber}
                            {invoice.isEstimated && (
                              <Badge variant="outline">Estimativa</Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>{invoice.contract.client.name}</TableCell>
                        <TableCell>
                          <div>{Number(invoice.billedConsumption).toLocaleString("pt-MZ")} m³ facturados</div>
                          {invoice.reconciledEstimates.length > 0 ||
                          Number(invoice.consumptionCreditApplied) > 0 ||
                          Number(invoice.consumptionCreditRemaining) > 0 ? (
                            <div className="text-xs text-neutral-medium">
                              Medido: {Number(invoice.consumption).toLocaleString("pt-MZ")} m³ ·{" "}
                              Estimativas abatidas:{" "}
                              {Number(invoice.estimatedConsumptionApplied).toLocaleString("pt-MZ")} m³ ·{" "}
                              Crédito restante:{" "}
                              {Number(invoice.consumptionCreditRemaining).toLocaleString("pt-MZ")} m³
                            </div>
                          ) : null}
                        </TableCell>
                        <TableCell className="font-semibold">
                          {Number(invoice.totalAmount).toFixed(2)} MT
                          {Number(invoice.lateFeeAmount) > 0 && (
                            <div className="text-xs font-normal text-destructive">
                              Inclui multa de {Number(invoice.lateFeeAmount).toFixed(2)} MT
                            </div>
                          )}
                        </TableCell>
                        <TableCell
                          className={
                            invoice.isOverdue ? "text-red-600 font-bold" : ""
                          }
                        >
                          {Number(invoice.remainingAmount).toFixed(2)} MT
                        </TableCell>
                        <TableCell>
                          {new Date(invoice.dueDate).toLocaleDateString(
                            "pt-PT"
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge
                            className={getStatusColor(
                              invoice.status,
                              invoice.isOverdue
                            )}
                          >
                            {getStatusLabel(invoice.status, invoice.isOverdue)}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <InvoicePDFButton
                            hasPayments={invoice.totalAmount > invoice.remainingAmount}
                            isPaid={invoice.status === "PAID" || Number(invoice.remainingAmount) <= 0}
                            invoiceId={invoice.id}
                            invoiceNumber={invoice.invoiceNumber}
                            consumption={invoice.billedConsumption}
                          />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              <div className="flex items-center justify-between mt-6 pt-6 border-t">
                <div className="text-sm text-neutral-medium">
                  Página {pagination?.currentPage} de {pagination?.totalPages} (
                  {pagination?.totalCount} registos)
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handlePreviousPage}
                    disabled={currentPage === 1}
                    className="gap-1 bg-transparent"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    Anterior
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleNextPage}
                    disabled={
                      pagination ? currentPage >= pagination.totalPages : false
                    } // <-- aqui
                    className="gap-1"
                  >
                    Próximo
                    <ChevronRight className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={isInvoiceDialogOpen}
        onOpenChange={(open) => {
          if (!isGeneratingInvoices) setIsInvoiceDialogOpen(open);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Facturar {invoicePreview?.monthLabel ?? "o mês actual"}
            </DialogTitle>
            <DialogDescription>
              O sistema verificou as leituras e as facturas existentes para
              evitar duplicações.
            </DialogDescription>
          </DialogHeader>
          {invoicePreview && (
            <div className="space-y-2 rounded-md bg-muted p-4 text-sm">
              <p>
                Leituras encontradas: <strong>{invoicePreview.readingsAvailable}</strong>
              </p>
              <p>
                Leituras prontas para facturar:{" "}
                <strong>{invoicePreview.readingsToInvoice}</strong>
              </p>
              <p>
                Primeiras leituras incluídas:{" "}
                <strong>{invoicePreview.initialReadingsAvailable}</strong>
              </p>
              <p>
                Contadores sem leitura:{" "}
                <strong>{invoicePreview.metersWithoutReadings}</strong>
              </p>
              <p>
                Já facturados ou estimados:{" "}
                <strong>{invoicePreview.alreadyInvoiced}</strong>
              </p>
            </div>
          )}
          <p className="text-sm text-muted-foreground">
            Deseja incluir também os contadores sem leitura? Nesse caso, será
            criada uma estimativa com base nas últimas facturas reais; sem
            histórico, aplica-se o encargo mínimo.
          </p>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="outline"
              onClick={() => handleGenerateAutomaticInvoices(false)}
              disabled={isGeneratingInvoices}
            >
              Só com leitura
            </Button>
            <Button
              onClick={() => handleGenerateAutomaticInvoices(true)}
              disabled={isGeneratingInvoices}
            >
              {isGeneratingInvoices
                ? "A gerar facturas..."
                : "Incluir sem leitura"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
