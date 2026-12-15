"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FileText, ChevronLeft, ChevronRight, Ban, Search } from "lucide-react";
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
import { Textarea } from "@/components/ui/textarea";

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
  hasPayments: boolean;
  cancellationReason: string | null;
}

type InvoiceStatusFilter = "UNPAID" | "ALL" | "PENDING" | "PAID" | "OVERDUE" | "CANCELED";

const INVOICE_PAGE_SIZE = 10;

function isInvoiceStatusFilter(value: string | null): value is InvoiceStatusFilter {
  return (
    value === "UNPAID" ||
    value === "ALL" ||
    value === "PENDING" ||
    value === "PAID" ||
    value === "OVERDUE" ||
    value === "CANCELED"
  );
}

function updateInvoicesUrl(status: InvoiceStatusFilter, page: number) {
  const url = new URL(window.location.href);
  url.searchParams.set("status", status);
  if (page > 1) url.searchParams.set("page", String(page));
  else url.searchParams.delete("page");
  window.history.replaceState(window.history.state, "", url);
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
  const userId = session?.user.id;
  const companyId = session?.user.companyId;
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [statusFilter, setStatusFilter] =
    useState<InvoiceStatusFilter>("UNPAID");
  const [invoiceSearch, setInvoiceSearch] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [summary, setSummary] = useState<InvoiceSummary | null>(null);
  const [isUrlInitialized, setIsUrlInitialized] = useState(false);
  const [invoicePreview, setInvoicePreview] =
    useState<AutomaticInvoicePreview | null>(null);
  const [isPreviewingInvoices, setIsPreviewingInvoices] = useState(false);
  const [isGeneratingInvoices, setIsGeneratingInvoices] = useState(false);
  const [isInvoiceDialogOpen, setIsInvoiceDialogOpen] = useState(false);
  const [invoiceToCancel, setInvoiceToCancel] = useState<Invoice | null>(null);
  const [cancellationReason, setCancellationReason] = useState("");
  const [isCancelingInvoice, setIsCancelingInvoice] = useState(false);

  const fetchInvoices = useCallback(async () => {
    if (!canViewInvoices) return;

    setIsLoading(true);
    try {
      const response = await fetch("/api/admin/invoices/list?all=true", {
        cache: "no-store",
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Erro ao carregar facturas.");
      }
      setInvoices(data.invoices || []);
      setSummary(data.summary);
    } catch (error) {
      console.error("Error fetching invoices:", error);
      toast.error(
        error instanceof Error ? error.message : "Erro ao carregar facturas",
      );
    } finally {
      setIsLoading(false);
    }
  }, [canViewInvoices]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const status = params.get("status");
    const requestedPage = Number.parseInt(params.get("page") ?? "1", 10);
    const initialStatus = isInvoiceStatusFilter(status) ? status : "UNPAID";
    const initialPage =
      Number.isSafeInteger(requestedPage) && requestedPage > 0
        ? requestedPage
        : 1;
    setStatusFilter(initialStatus);
    setCurrentPage(initialPage);
    updateInvoicesUrl(initialStatus, initialPage);
    setIsUrlInitialized(true);
  }, []);

  useEffect(() => {
    if (!userId || !canViewInvoices || !isUrlInitialized) return;
    void fetchInvoices();
  }, [userId, companyId, canViewInvoices, isUrlInitialized, fetchInvoices]);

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

  const handleCancelInvoice = async () => {
    if (!invoiceToCancel) return;
    const reason = cancellationReason.trim();
    if (!reason) {
      toast.error("Indique o motivo do cancelamento.");
      return;
    }

    setIsCancelingInvoice(true);
    try {
      const response = await fetch("/api/admin/invoices/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invoiceId: invoiceToCancel.id, reason }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Não foi possível cancelar a factura.");
      }

      toast.success(`Factura ${invoiceToCancel.invoiceNumber} cancelada. Motivo registado nos logs.`);
      setInvoiceToCancel(null);
      setCancellationReason("");
      await fetchInvoices();
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Não foi possível cancelar a factura.",
      );
    } finally {
      setIsCancelingInvoice(false);
    }
  };

  const getStatusColor = (status: string, isOverdue: boolean) => {
    if (isOverdue) return "bg-red-100 text-red-800";
    if (status === "PAID") return "bg-green-100 text-green-800";
    if (status === "PENDING") return "bg-yellow-100 text-yellow-800";
    if (status === "CANCELED") return "bg-gray-100 text-gray-600";
    return "bg-gray-100 text-gray-800";
  };

  const getStatusLabel = (status: string, isOverdue: boolean) => {
    if (status === "CANCELED") return "CANCELADA";
    if (isOverdue) return "ATRASADA";
    return status;
  };

  const stats = {
    total: summary?.total ?? 0,
    pending: summary?.pending ?? 0,
    paid: summary?.paid ?? 0,
    overdue: summary?.overdue ?? 0,
  };

  const filteredInvoices = useMemo(
    () =>
      invoices.filter((invoice) => {
        const query = invoiceSearch.trim().toLocaleLowerCase();
        const matchesSearch =
          !query ||
          invoice.invoiceNumber.toLocaleLowerCase().includes(query) ||
          invoice.contract.client.name.toLocaleLowerCase().includes(query);
        if (statusFilter === "UNPAID") {
          return matchesSearch && (invoice.status === "PENDING" || invoice.status === "OVERDUE");
        }
        if (statusFilter === "ALL") return matchesSearch;
        if (statusFilter === "PENDING") {
          return matchesSearch && invoice.status === "PENDING" && !invoice.isOverdue;
        }
        if (statusFilter === "OVERDUE") return matchesSearch && invoice.isOverdue;
        return matchesSearch && invoice.status === statusFilter;
      }),
    [invoiceSearch, invoices, statusFilter],
  );
  const totalPages = Math.ceil(filteredInvoices.length / INVOICE_PAGE_SIZE);
  const visibleInvoices = filteredInvoices.slice(
    (currentPage - 1) * INVOICE_PAGE_SIZE,
    currentPage * INVOICE_PAGE_SIZE,
  );

  useEffect(() => {
    if (!isLoading && currentPage > Math.max(totalPages, 1)) {
      const lastPage = Math.max(totalPages, 1);
      setCurrentPage(lastPage);
      updateInvoicesUrl(statusFilter, lastPage);
    }
  }, [currentPage, isLoading, statusFilter, totalPages]);

  const handleNextPage = () => {
    if (currentPage < totalPages) {
      const nextPage = currentPage + 1;
      setCurrentPage(nextPage);
      updateInvoicesUrl(statusFilter, nextPage);
    }
  };

  const handlePreviousPage = () => {
    if (currentPage > 1) {
      const previousPage = currentPage - 1;
      setCurrentPage(previousPage);
      updateInvoicesUrl(statusFilter, previousPage);
    }
  };

  const handleStatusFilterChange = (value: string) => {
    if (!isInvoiceStatusFilter(value)) return;
    setStatusFilter(value);
    setCurrentPage(1);
    updateInvoicesUrl(value, 1);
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
      <div className="flex flex-col gap-4 sm:flex-row">
        <div className="w-48">
          <Select
            value={statusFilter}
            onValueChange={handleStatusFilterChange}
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
              <SelectItem value="CANCELED">Canceladas</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="relative w-full max-w-md">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-medium" />
          <Input
            value={invoiceSearch}
            onChange={(event) => {
              setInvoiceSearch(event.target.value);
              setCurrentPage(1);
              updateInvoicesUrl(statusFilter, 1);
            }}
            placeholder="Pesquisar por cliente ou nº de factura..."
            className="pl-9"
          />
        </div>
      </div>

      {/* Invoices Table */}
      <Card>
        <CardHeader>
          <CardTitle>
            {statusFilter === "UNPAID"
              ? "Facturas por pagar"
              : statusFilter === "PENDING"
                ? "Facturas pendentes"
                : statusFilter === "PAID"
                  ? "Facturas pagas"
                  : statusFilter === "OVERDUE"
                    ? "Facturas atrasadas"
                      : statusFilter === "CANCELED"
                        ? "Facturas canceladas"
                        : "Todas as facturas"}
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
          ) : filteredInvoices.length === 0 ? (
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
                    {visibleInvoices.map((invoice) => (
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
                          <div className="space-y-1">
                            <Badge
                              className={getStatusColor(
                                invoice.status,
                                invoice.isOverdue
                              )}
                            >
                              {getStatusLabel(invoice.status, invoice.isOverdue)}
                            </Badge>
                            {invoice.status === "CANCELED" && invoice.cancellationReason && (
                              <p className="max-w-56 whitespace-normal text-left text-xs text-neutral-medium">
                                Motivo: {invoice.cancellationReason}
                              </p>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-2">
                            <InvoicePDFButton
                              hasPayments={invoice.totalAmount > invoice.remainingAmount}
                              isPaid={
                                invoice.status === "PAID" ||
                                invoice.status === "CANCELED" ||
                                Number(invoice.remainingAmount) <= 0
                              }
                              invoiceId={invoice.id}
                              invoiceNumber={invoice.invoiceNumber}
                            />
                            {session?.user.role === "ADMIN" &&
                              (invoice.status === "PENDING" || invoice.status === "OVERDUE") &&
                              !invoice.hasPayments && (
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="outline"
                                  className="text-destructive hover:text-destructive"
                                  aria-label={`Cancelar factura ${invoice.invoiceNumber}`}
                                  title="Cancelar factura"
                                  onClick={() => {
                                    setInvoiceToCancel(invoice);
                                    setCancellationReason("");
                                  }}
                                >
                                  <Ban className="h-4 w-4" />
                                </Button>
                              )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              <div className="flex items-center justify-between mt-6 pt-6 border-t">
                <div className="text-sm text-neutral-medium">
                  {filteredInvoices.length} registos · Página {currentPage} de{" "}
                  {Math.max(totalPages, 1)}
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
                    disabled={currentPage >= totalPages}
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
        open={invoiceToCancel !== null}
        onOpenChange={(open) => {
          if (isCancelingInvoice) return;
          if (!open) {
            setInvoiceToCancel(null);
            setCancellationReason("");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancelar factura {invoiceToCancel?.invoiceNumber}</DialogTitle>
            <DialogDescription>
              O cancelamento é definitivo e só está disponível para facturas sem pagamentos.
              Indique o motivo.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="invoice-cancellation-reason">Motivo do cancelamento *</Label>
            <Textarea
              id="invoice-cancellation-reason"
              value={cancellationReason}
              onChange={(event) => setCancellationReason(event.target.value)}
              placeholder="Ex.: factura emitida por engano ou duplicada."
              maxLength={1000}
              disabled={isCancelingInvoice}
              rows={4}
            />
            <p className="text-right text-xs text-neutral-medium">
              {cancellationReason.length}/1000
            </p>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setInvoiceToCancel(null)}
              disabled={isCancelingInvoice}
            >
              Voltar
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleCancelInvoice}
              disabled={isCancelingInvoice || !cancellationReason.trim()}
            >
              {isCancelingInvoice ? "A cancelar..." : "Confirmar cancelamento"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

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
