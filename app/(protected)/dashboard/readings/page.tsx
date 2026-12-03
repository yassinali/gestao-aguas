"use client";

import type React from "react";

import { useState, useEffect, useRef, useCallback } from "react";
import { useSessionData } from "@/lib/hooks/useSessionData";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Download,
  Droplet,
  AlertCircle,
  Upload,
  Search,
  Pencil,
  Receipt,
  Save,
  X,
  ChevronLeft,
  ChevronRight,
  MessageSquareText,
} from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { toast } from "sonner";
import { getCurrentMaputoMonth } from "@/lib/maputo-month";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface ClientMeter {
  id: string;
  meterNumber: string;
  serialNumber: string;
  clientId: string;
  lastReading: number;
  lastReadingDate: string | null;
  status: string;
  contract: {
    client: {
      name: string;
    };
  };
}

interface CalculatedValues {
  consumption: number;
  baseCharge: number;
  totalAmount: number;
}

interface ImportPreviewRow {
  rowNumber: number;
  meterNumber: string | null;
  clientName: string | null;
  contractNumber: number | null;
  previousReading: string | null;
  reading: string | null;
  consumption: string | null;
  error: string | null;
}

interface ReadingHistoryInvoice {
  id: string;
  invoiceNumber: string;
  consumption: string;
  billedConsumption: string;
  estimatedConsumptionApplied: string;
  consumptionCreditApplied: string;
  consumptionCreditRemaining: string;
  reconciledEstimates: {
    estimatedConsumption: string;
    estimatedInvoice: {
      invoiceNumber: string;
      estimatedForPeriod: string | null;
    };
  }[];
  status: string;
  isEstimated: boolean;
  dueDate: string;
  totalAmount: string;
  lateFeeAmount: string;
  paidAmount: string;
}

interface ReadingHistoryRow {
  id: string;
  meterId: string;
  readingDate: string;
  previousReading: string;
  reading: string;
  consumption: string;
  isInitialReading: boolean;
  notes: string | null;
  lockedByInvoice: boolean;
  meter: { id: string; meterNumber: string };
  contract: {
    contractNumber: number;
    client: { id: string; name: string; email: string; phone: string };
  };
  recordedBy: { name: string };
  invoices: ReadingHistoryInvoice[];
}

interface ReadingHistoryPagination {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

type ReadingInvoiceFilter = "all" | "invoiced" | "uninvoiced" | "none";

const READING_HISTORY_PAGE_SIZE = 10;

function isReadingInvoiceFilter(value: string | null): value is ReadingInvoiceFilter {
  return (
    value === "all" ||
    value === "invoiced" ||
    value === "uninvoiced" ||
    value === "none"
  );
}

const readingInvoiceStatusLabels: Record<string, string> = {
  PENDING: "Pendente",
  PAID: "Paga",
  OVERDUE: "Atrasada",
  CANCELED: "Cancelada",
};

function getCurrentMaputoDate() {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Africa/Maputo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;
  return year && month && day ? `${year}-${month}-${day}` : "";
}

function isValidDateFilter(value: string | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}

function updateHistoryPageInUrl(page: number) {
  const params = new URLSearchParams(window.location.search);
  params.set("page", String(page));
  const url = new URL(window.location.href);
  url.search = params.toString();
  window.history.replaceState(window.history.state, "", url);
}

export default function MeterReadingsPage() {
  const { data: session } = useSessionData();
  const userId = session?.user?.id;
  const userRole = session?.user?.role;
  const [meters, setMeters] = useState<ClientMeter[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selectedMeterId, setSelectedMeterId] = useState("");
  const [currentReading, setCurrentReading] = useState("");
  const [notes, setNotes] = useState("");
  const [calculatedValues, setCalculatedValues] =
    useState<CalculatedValues | null>(null);
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMaputoMonth);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDownloadingTemplate, setIsDownloadingTemplate] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [importPreview, setImportPreview] = useState<ImportPreviewRow[] | null>(
    null,
  );
  const [canConfirmImport, setCanConfirmImport] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const historyPageRef = useRef(1);
  const [historyStartDate, setHistoryStartDate] = useState(
    () => `${getCurrentMaputoMonth()}-01`,
  );
  const [historyEndDate, setHistoryEndDate] = useState(getCurrentMaputoDate);
  const [historySearch, setHistorySearch] = useState("");
  const [historyFilters, setHistoryFilters] = useState(() => ({
    from: `${getCurrentMaputoMonth()}-01`,
    to: getCurrentMaputoDate(),
    search: "",
    invoiceStatus: "all" as ReadingInvoiceFilter,
  }));
  const [historyInvoiceFilter, setHistoryInvoiceFilter] =
    useState<ReadingInvoiceFilter>("all");
  const [areHistoryFiltersInitialized, setAreHistoryFiltersInitialized] =
    useState(false);
  const [historyRows, setHistoryRows] = useState<ReadingHistoryRow[]>([]);
  const [historyPagination, setHistoryPagination] =
    useState<ReadingHistoryPagination>({
      page: 1,
      pageSize: READING_HISTORY_PAGE_SIZE,
      total: 0,
      totalPages: 0,
    });
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [editingReadingId, setEditingReadingId] = useState<string | null>(null);
  const [editingReadingValue, setEditingReadingValue] = useState("");
  const [editingReadingNotes, setEditingReadingNotes] = useState("");
  const [savingReadingId, setSavingReadingId] = useState<string | null>(null);
  const [selectedReadingNotes, setSelectedReadingNotes] = useState<{
    meterNumber: string;
    content: string;
  } | null>(null);
  const [generatingInvoiceId, setGeneratingInvoiceId] = useState<string | null>(
    null,
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const defaultFrom = `${getCurrentMaputoMonth()}-01`;
    const defaultTo = getCurrentMaputoDate();
    const fromParam = params.get("from");
    const toParam = params.get("to");
    const requestedPage = Number(params.get("page") ?? "1");
    let from = isValidDateFilter(fromParam) ? fromParam : defaultFrom;
    let to = isValidDateFilter(toParam) ? toParam : defaultTo;

    if (from > to) {
      from = defaultFrom;
      to = defaultTo;
    }

    const invoiceStatusParam = params.get("invoiceStatus");
    const filters = {
      from,
      to,
      search: params.get("search")?.trim() ?? "",
      invoiceStatus: isReadingInvoiceFilter(invoiceStatusParam)
        ? invoiceStatusParam
        : "all",
    };
    const page =
      Number.isSafeInteger(requestedPage) && requestedPage > 0
        ? requestedPage
        : 1;
    historyPageRef.current = page;
    setHistoryPagination((current) => ({ ...current, page }));
    setHistoryStartDate(filters.from);
    setHistoryEndDate(filters.to);
    setHistorySearch(filters.search);
    setHistoryInvoiceFilter(filters.invoiceStatus);
    setHistoryFilters(filters);
    setAreHistoryFiltersInitialized(true);
  }, []);

  const loadReadingHistory = useCallback(
    async (filters = historyFilters) => {
      setIsLoadingHistory(true);
      try {
        const params = new URLSearchParams({
          from: filters.from,
          to: filters.to,
        });
        if (filters.search.trim()) params.set("search", filters.search.trim());
        params.set("invoiceStatus", filters.invoiceStatus);

        const response = await fetch(
          `/api/admin/meter-readings/history?${params.toString()}`,
        );
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.error || "Não foi possível carregar as leituras.");
        }

        setHistoryRows(data.readings);
        const total = data.readings.length;
        const totalPages = Math.ceil(total / READING_HISTORY_PAGE_SIZE);
        const requestedPage = historyPageRef.current;
        const page = Math.min(requestedPage, Math.max(totalPages, 1));
        if (page !== requestedPage) updateHistoryPageInUrl(page);
        historyPageRef.current = page;
        setHistoryPagination({
          page,
          pageSize: READING_HISTORY_PAGE_SIZE,
          total,
          totalPages,
        });
      } catch (error) {
        setHistoryRows([]);
        historyPageRef.current = 1;
        updateHistoryPageInUrl(1);
        setHistoryPagination({
          page: 1,
          pageSize: READING_HISTORY_PAGE_SIZE,
          total: 0,
          totalPages: 0,
        });
        toast.error(
          error instanceof Error
            ? error.message
            : "Não foi possível carregar as leituras.",
        );
      } finally {
        setIsLoadingHistory(false);
      }
    },
    [historyFilters],
  );

  useEffect(() => {
    const fetchMeters = async () => {
      if (
        !userId ||
        (userRole !== "ADMIN" && userRole !== "CASHIER")
      )
        return;

      try {
        const response = await fetch("/api/admin/meters");
        if (response.ok) {
          const data = await response.json();
          setMeters(data.meters);
        }
      } catch (error) {
        console.error("Error fetching meters:", error);
        toast("Erro ao carregar contadores");
      } finally {
        setIsLoading(false);
      }
    };

    fetchMeters();
  }, [userId, userRole]);

  useEffect(() => {
    if (
      !areHistoryFiltersInitialized ||
      !userId ||
      (userRole !== "ADMIN" && userRole !== "CASHIER")
    ) {
      return;
    }
    void loadReadingHistory(historyFilters);
  }, [
    areHistoryFiltersInitialized,
    userId,
    userRole,
    historyFilters,
    loadReadingHistory,
  ]);

  const selectedMeter = meters.find((m) => m.id === selectedMeterId);
  const visibleHistoryRows = historyRows.slice(
    (historyPagination.page - 1) * READING_HISTORY_PAGE_SIZE,
    historyPagination.page * READING_HISTORY_PAGE_SIZE,
  );

  const handleDownloadTemplate = async () => {
    setIsDownloadingTemplate(true);
    try {
      const response = await fetch(
        `/api/admin/meter-readings/template?month=${encodeURIComponent(selectedMonth)}`,
      );
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "Não foi possível descarregar o modelo.");
      }

      const file = await response.blob();
      const url = window.URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = `leituras-${selectedMonth}.xlsx`;
      link.click();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Não foi possível descarregar o modelo.",
      );
    } finally {
      setIsDownloadingTemplate(false);
    }
  };

  const submitImport = async (action: "preview" | "confirm") => {
    if (!selectedFile) {
      toast.error("Seleccione o ficheiro Excel preenchido.");
      return;
    }

    if (action === "preview") setIsPreviewing(true);
    else setIsImporting(true);

    try {
      const formData = new FormData();
      formData.append("month", selectedMonth);
      formData.append("file", selectedFile);
      formData.append("action", action);

      const response = await fetch("/api/admin/meter-readings/import", {
        method: "POST",
        body: formData,
      });
      const data = await response.json();
      if (!response.ok) {
        const details = Array.isArray(data.details)
          ? data.details
              .slice(0, 3)
              .map((item: { row: number; message: string }) => `Linha ${item.row}: ${item.message}`)
              .join(" ")
          : "";
        throw new Error([data.error, details].filter(Boolean).join(" "));
      }

      if (action === "preview") {
        setImportPreview(data.preview);
        setCanConfirmImport(data.canConfirm);
        if (data.canConfirm) {
          toast.success(
            `${data.preview.length} leituras prontas para revisão. Ainda não foram registadas.`,
          );
        } else {
          toast.error(
            `Foram encontrados ${data.totalErrors} erro(s). Corrija o ficheiro antes de confirmar.`,
          );
        }
        return;
      }

      toast.success(
        `${data.created} leituras registadas. Nenhuma factura foi criada.`,
      );
      setSelectedFile(null);
      setImportPreview(null);
      setCanConfirmImport(false);
      if (fileInputRef.current) fileInputRef.current.value = "";

      const metersResponse = await fetch("/api/admin/meters");
      if (metersResponse.ok) {
        const metersData = await metersResponse.json();
        setMeters(metersData.meters);
      }
      await loadReadingHistory(historyFilters);
    } catch (error) {
      setImportPreview(null);
      setCanConfirmImport(false);
      toast.error(
        error instanceof Error ? error.message : "Erro ao importar leituras.",
      );
    } finally {
      if (action === "preview") setIsPreviewing(false);
      else setIsImporting(false);
    }
  };

  const handlePreviewReadings = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void submitImport("preview");
  };

  const handleConfirmReadings = () => {
    void submitImport("confirm");
  };

  const handleHistorySearch = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (historyStartDate && historyEndDate && historyStartDate > historyEndDate) {
      toast.error("A data inicial não pode ser posterior à data final.");
      return;
    }

    const filters = {
      from: historyStartDate,
      to: historyEndDate,
      search: historySearch.trim(),
      invoiceStatus: historyInvoiceFilter,
    };
    historyPageRef.current = 1;
    setHistoryPagination((current) => ({ ...current, page: 1 }));
    const params = new URLSearchParams(window.location.search);
    params.set("from", filters.from);
    params.set("to", filters.to);
    if (filters.search) params.set("search", filters.search);
    else params.delete("search");
    params.set("invoiceStatus", filters.invoiceStatus);
    params.set("page", "1");

    const url = new URL(window.location.href);
    url.search = params.toString();
    window.history.replaceState(window.history.state, "", url);
    setHistoryFilters(filters);
  };

  const toggleInvoiceFilter = (status: "invoiced" | "uninvoiced") => {
    setHistoryInvoiceFilter((current) => {
      const includesInvoiced = current === "all" || current === "invoiced";
      const includesUninvoiced =
        current === "all" || current === "uninvoiced";
      const isIncluded =
        status === "invoiced" ? includesInvoiced : includesUninvoiced;
      const otherIsIncluded =
        status === "invoiced" ? includesUninvoiced : includesInvoiced;

      if (isIncluded) {
        if (!otherIsIncluded) return "none";
        return status === "invoiced" ? "uninvoiced" : "invoiced";
      }
      if (!otherIsIncluded) return "all";
      return status;
    });
  };

  const changeHistoryPage = (page: number) => {
    updateHistoryPageInUrl(page);
    historyPageRef.current = page;
    setHistoryPagination((current) => ({ ...current, page }));
  };

  const startEditingReading = (reading: ReadingHistoryRow) => {
    setEditingReadingId(reading.id);
    setEditingReadingValue(reading.reading);
    setEditingReadingNotes(reading.notes ?? "");
  };

  const cancelEditingReading = () => {
    setEditingReadingId(null);
    setEditingReadingValue("");
    setEditingReadingNotes("");
  };

  const saveReadingCorrection = async (reading: ReadingHistoryRow) => {
    const rawReadingValue = editingReadingValue.trim().replace(",", ".");
    const readingValue = Number(rawReadingValue);
    if (!rawReadingValue || !Number.isFinite(readingValue) || readingValue < 0) {
      toast.error("Introduza uma leitura válida, igual ou superior a zero.");
      return;
    }
    if (readingValue < Number(reading.previousReading)) {
      toast.error(
        `A leitura não pode ser inferior à leitura anterior (${reading.previousReading} m³).`,
      );
      return;
    }

    setSavingReadingId(reading.id);
    try {
      const response = await fetch(`/api/admin/meter-readings/${reading.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reading: readingValue,
          notes: editingReadingNotes,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Não foi possível corrigir a leitura.");
      }

      toast.success("Alterações guardadas com sucesso.");
      cancelEditingReading();
      await loadReadingHistory(historyFilters);

      const metersResponse = await fetch("/api/admin/meters");
      if (metersResponse.ok) {
        const metersData = await metersResponse.json();
        setMeters(metersData.meters);
      }
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Não foi possível corrigir a leitura.",
      );
    } finally {
      setSavingReadingId(null);
    }
  };

  const generateInvoiceForReading = async (reading: ReadingHistoryRow) => {
    setGeneratingInvoiceId(reading.id);
    try {
      const response = await fetch("/api/cashier/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ readingId: reading.id }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Não foi possível gerar a factura.");
      }
      if (typeof data.invoice?.invoiceNumber !== "string") {
        throw new Error("A resposta do servidor não confirmou a factura.");
      }

      toast.success(`Factura ${data.invoice.invoiceNumber} emitida.`);
      await loadReadingHistory(historyFilters);
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Não foi possível gerar a factura.",
      );
    } finally {
      setGeneratingInvoiceId(null);
    }
  };

  const handleReadingChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const reading = e.target.value;
    setCurrentReading(reading);

    if (!selectedMeter || !reading) {
      setCalculatedValues(null);
      return;
    }

    const readingValue = Number.parseFloat(reading);
    const previousReading = selectedMeter.lastReading || 0;

    if (isNaN(readingValue) || readingValue < previousReading) {
      setCalculatedValues(null);
      return;
    }

    // Calculate values based on company pricing
    const consumption = readingValue - previousReading;

    try {
      const response = await fetch("/api/admin/meter-readings/calculate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          consumption,
          previousReading,
          currentReading: readingValue,
        }),
      });

      if (response.ok) {
        const data = await response.json();
        setCalculatedValues(data);
      }
    } catch (error) {
      console.error(" Error calculating values:", error);
    }
  };

  const handleSubmit = async () => {
    if (!selectedMeter || !currentReading) {
      toast("Seleccione um contador e insira a leitura");
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch("/api/admin/meter-readings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          meterId: selectedMeterId,
          clientId: selectedMeter.clientId,
          reading: Number.parseFloat(currentReading),
          previousReading: selectedMeter.lastReading || 0,
          notes: notes || null,
        }),
      });

      if (response.ok) {
        const data = await response.json();
        toast(`Leitura registada com sucesso!`);
        setCurrentReading("");
        setNotes("");
        setSelectedMeterId("");
        setCalculatedValues(null);

        // Refresh meters
        const metersRes = await fetch("/api/admin/meters");
        if (metersRes.ok) {
          const metersData = await metersRes.json();
          setMeters(metersData.meters);
        }
        await loadReadingHistory(historyFilters);
      } else {
        throw new Error("Erro ao registrar leitura");
      }
    } catch (error) {
      console.error(" Error submitting reading:", error);
      toast("Erro ao registrar leitura");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (
    !session ||
    (session.user.role !== "ADMIN" && session.user.role !== "CASHIER")
  ) {
    return <p>Não tem permissão para aceder a esta página</p>;
  }

  return (
    <div className="p-8 space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-neutral-dark flex items-center gap-2">
          <Droplet className="w-8 h-8 text-primary" />
          Lançamento de Leituras
        </h1>
        <p className="mt-2">Registe as leituras de contadores para faturação</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Importar leituras por Excel</CardTitle>
          <CardDescription>
            Descarregue o modelo com os contadores activos, preencha as leituras
            e carregue-o para pré-visualizar. As linhas sem leitura serão
            ignoradas; nada será registado até confirmar e não serão criadas
            facturas.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handlePreviewReadings} className="grid gap-4 md:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="reading-month">Mês de registo</Label>
              <Input
                id="reading-month"
                type="month"
                value={selectedMonth}
                max={getCurrentMaputoMonth()}
                disabled={isImporting || isPreviewing}
                onChange={(event) => {
                  setSelectedMonth(event.target.value);
                  setImportPreview(null);
                  setCanConfirmImport(false);
                }}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="reading-file">Ficheiro Excel (.xlsx)</Label>
              <Input
                ref={fileInputRef}
                id="reading-file"
                type="file"
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                disabled={isImporting || isPreviewing}
                onChange={(event) => {
                  setSelectedFile(event.target.files?.[0] ?? null);
                  setImportPreview(null);
                  setCanConfirmImport(false);
                }}
              />
            </div>
            <div className="flex flex-col justify-end gap-2 sm:flex-row">
              <Button
                type="button"
                variant="outline"
                onClick={handleDownloadTemplate}
                disabled={isDownloadingTemplate || isImporting || isPreviewing}
              >
                <Download className="mr-2 h-4 w-4" />
                {isDownloadingTemplate ? "A preparar..." : "Descarregar modelo"}
              </Button>
              <Button
                type="submit"
                disabled={
                  !selectedFile ||
                  isImporting ||
                  isPreviewing ||
                  isDownloadingTemplate
                }
              >
                <Upload className="mr-2 h-4 w-4" />
                {isPreviewing ? "A analisar..." : "Pré-visualizar leituras"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {importPreview && (
        <Card>
          <CardHeader>
            <CardTitle>Rever leituras antes de registar</CardTitle>
            <CardDescription>
              Confirme o cliente, contador e valores. Nenhuma leitura será
              gravada até seleccionar “Confirmar e registar”.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {!canConfirmImport && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>
                  O ficheiro tem erros. Corrija as linhas assinaladas e carregue
                  novamente; a confirmação está bloqueada.
                </AlertDescription>
              </Alert>
            )}
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Linha</TableHead>
                    <TableHead>Cliente</TableHead>
                    <TableHead>Contrato</TableHead>
                    <TableHead>Contador</TableHead>
                    <TableHead>Leitura anterior</TableHead>
                    <TableHead>Leitura actual</TableHead>
                    <TableHead>Consumo</TableHead>
                    <TableHead>Validação</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {importPreview.map((row) => (
                    <TableRow
                      key={row.rowNumber}
                      className={row.error ? "bg-red-50" : ""}
                    >
                      <TableCell>{row.rowNumber}</TableCell>
                      <TableCell>{row.clientName || "-"}</TableCell>
                      <TableCell>{row.contractNumber ?? "-"}</TableCell>
                      <TableCell>{row.meterNumber || "-"}</TableCell>
                      <TableCell>{row.previousReading ?? "-"}</TableCell>
                      <TableCell>{row.reading ?? "-"}</TableCell>
                      <TableCell>{row.consumption ?? "-"}</TableCell>
                      <TableCell>
                        {row.error ? (
                          <span className="font-medium text-red-700">
                            {row.error}
                          </span>
                        ) : (
                          <span className="text-green-700">Pronta</span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={isImporting || isPreviewing}
                onClick={() => {
                  setImportPreview(null);
                  setCanConfirmImport(false);
                }}
              >
                Cancelar revisão
              </Button>
              <Button
                type="button"
                disabled={
                  !canConfirmImport || isImporting || isPreviewing
                }
                onClick={handleConfirmReadings}
              >
                {isImporting
                  ? "A registar..."
                  : `Confirmar e registar (${importPreview.length})`}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Histórico e correcção de leituras</CardTitle>
          <CardDescription>
            Pesquise por cliente, contacto, contrato ou contador. Edite a
            leitura directamente na grelha. Leituras com factura emitida ficam
            bloqueadas; as primeiras leituras usam zero como base e podem ser
            facturadas normalmente.
          </CardDescription>
          <form
            onSubmit={handleHistorySearch}
            className="grid gap-3 md:grid-cols-2 xl:grid-cols-5"
          >
            <div className="space-y-2">
              <Label htmlFor="reading-history-search">Cliente / contador</Label>
              <Input
                id="reading-history-search"
                value={historySearch}
                onChange={(event) => setHistorySearch(event.target.value)}
                placeholder="Nome, telefone, contrato..."
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="reading-history-from">Data inicial</Label>
              <Input
                id="reading-history-from"
                type="date"
                value={historyStartDate}
                onChange={(event) => setHistoryStartDate(event.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="reading-history-to">Data final</Label>
              <Input
                id="reading-history-to"
                type="date"
                value={historyEndDate}
                onChange={(event) => setHistoryEndDate(event.target.value)}
                required
              />
            </div>
            <fieldset className="space-y-2 xl:col-span-3">
              <legend className="text-sm font-medium">Facturação</legend>
              <div className="flex flex-wrap gap-4">
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={historyInvoiceFilter === "all"}
                    onChange={(event) =>
                      setHistoryInvoiceFilter(
                        event.target.checked ? "all" : "none",
                      )
                    }
                  />
                  Todas
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={
                      historyInvoiceFilter === "all" ||
                      historyInvoiceFilter === "invoiced"
                    }
                    onChange={() => toggleInvoiceFilter("invoiced")}
                  />
                  Facturadas
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={
                      historyInvoiceFilter === "all" ||
                      historyInvoiceFilter === "uninvoiced"
                    }
                    onChange={() => toggleInvoiceFilter("uninvoiced")}
                  />
                  Não facturadas
                </label>
              </div>
            </fieldset>
            <div className="flex items-end xl:col-span-2">
              <Button
                type="submit"
                disabled={isLoadingHistory || Boolean(editingReadingId)}
              >
                <Search className="mr-2 h-4 w-4" />
                {isLoadingHistory ? "A pesquisar..." : "Pesquisar leituras"}
              </Button>
            </div>
          </form>
        </CardHeader>
        <CardContent className="space-y-4">
          {isLoadingHistory ? (
            <div className="py-8 text-center text-neutral-medium">
              A carregar leituras...
            </div>
          ) : historyRows.length === 0 ? (
            <div className="py-8 text-center text-neutral-medium">
              Não existem leituras para os filtros seleccionados.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Data</TableHead>
                    <TableHead>Cliente</TableHead>
                    <TableHead>Contrato</TableHead>
                    <TableHead>Contador</TableHead>
                    <TableHead>Anterior (m³)</TableHead>
                    <TableHead>Leitura actual (m³)</TableHead>
                    <TableHead>Consumo (m³)</TableHead>
                    <TableHead>Factura / pagamentos</TableHead>
                    <TableHead>Registado por</TableHead>
                    <TableHead>Acção</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visibleHistoryRows.map((row) => {
                    const isEditing = editingReadingId === row.id;
                    const isSaving = savingReadingId === row.id;
                    const hasInvoice = row.lockedByInvoice || row.invoices.some(
                      (invoice) =>
                        !invoice.isEstimated && invoice.status !== "CANCELED",
                    );
                    const draftValue = Number(
                      editingReadingValue.trim().replace(",", "."),
                    );
                    const displayedConsumption =
                      isEditing && Number.isFinite(draftValue)
                        ? draftValue - Number(row.previousReading)
                        : Number(row.consumption);

                    return (
                      <TableRow key={row.id} className="align-top">
                        <TableCell className="whitespace-nowrap">
                          {new Date(row.readingDate).toLocaleDateString("pt-PT", {
                            timeZone: "Africa/Maputo",
                          })}
                        </TableCell>
                        <TableCell>
                          <div className="font-medium">{row.contract.client.name}</div>
                          <div className="text-xs text-neutral-medium">
                            {row.contract.client.phone} · {row.contract.client.email}
                          </div>
                        </TableCell>
                        <TableCell>{row.contract.contractNumber}</TableCell>
                        <TableCell>{row.meter.meterNumber}</TableCell>
                        <TableCell>
                          {Number(row.previousReading).toLocaleString("pt-MZ")}
                        </TableCell>
                        <TableCell className="min-w-36">
                          {isEditing ? (
                            <Input
                              type="number"
                              min={row.previousReading}
                              step="0.001"
                              value={editingReadingValue}
                              onChange={(event) =>
                                setEditingReadingValue(event.target.value)
                              }
                              onKeyDown={(event) => {
                                if (event.key === "Escape") cancelEditingReading();
                                if (event.key === "Enter") {
                                  event.preventDefault();
                                  void saveReadingCorrection(row);
                                }
                              }}
                              aria-label={`Leitura actual do contador ${row.meter.meterNumber}`}
                              autoFocus
                            />
                          ) : (
                            Number(row.reading).toLocaleString("pt-MZ")
                          )}
                        </TableCell>
                        <TableCell>
                          {displayedConsumption !== null &&
                          Number.isFinite(displayedConsumption)
                            ? displayedConsumption.toLocaleString("pt-MZ")
                            : "-"}
                        </TableCell>
                        <TableCell className="min-w-48">
                          {row.invoices.length === 0 ? (
                            <span className="text-neutral-medium">Sem factura</span>
                          ) : (
                            row.invoices.map((invoice) => (
                              <div key={invoice.id} className="mb-1">
                                <span className="font-medium">
                                  {invoice.invoiceNumber}
                                </span>
                                <span className="text-xs text-neutral-medium">
                                  {" "}·{" "}
                                  {invoice.status === "PENDING" &&
                                  new Date(invoice.dueDate) < new Date()
                                    ? "Atrasada"
                                    : readingInvoiceStatusLabels[invoice.status] ??
                                      invoice.status}
                                  {" "}
                                  · Pago:{" "}
                                  {Number(invoice.paidAmount).toLocaleString("pt-MZ", {
                                    minimumFractionDigits: 2,
                                    maximumFractionDigits: 2,
                                  })}{" "}
                                  MT / Total:{" "}
                                  {(
                                    Number(invoice.totalAmount) +
                                    Number(invoice.lateFeeAmount)
                                  ).toLocaleString("pt-MZ", {
                                    minimumFractionDigits: 2,
                                    maximumFractionDigits: 2,
                                  })}{" "}
                                  MT
                                </span>
                                {invoice.reconciledEstimates.length > 0 ||
                                Number(invoice.consumptionCreditApplied) > 0 ||
                                Number(invoice.consumptionCreditRemaining) > 0 ? (
                                  <div className="mt-1 text-xs text-neutral-medium">
                                    Medido: {Number(invoice.consumption).toLocaleString("pt-MZ")} m³ ·{" "}
                                    Estimativas abatidas:{" "}
                                    {Number(invoice.estimatedConsumptionApplied).toLocaleString("pt-MZ")} m³ ·{" "}
                                    Facturado:{" "}
                                    {Number(invoice.billedConsumption).toLocaleString("pt-MZ")} m³ ·{" "}
                                    Crédito restante:{" "}
                                    {Number(invoice.consumptionCreditRemaining).toLocaleString("pt-MZ")} m³
                                  </div>
                                ) : null}
                              </div>
                            ))
                          )}
                        </TableCell>
                        <TableCell>{row.recordedBy.name}</TableCell>
                        <TableCell className="whitespace-nowrap">
                          <div className="flex flex-wrap gap-1">
                            {row.notes?.trim() && (
                              <Button
                                type="button"
                                size="icon-sm"
                                variant="ghost"
                                aria-label={`Ver notas do contador ${row.meter.meterNumber}`}
                                title="Ver notas"
                                onClick={() =>
                                  setSelectedReadingNotes({
                                    meterNumber: row.meter.meterNumber,
                                    content: row.notes ?? "",
                                  })
                                }
                              >
                                <MessageSquareText className="h-4 w-4" />
                              </Button>
                            )}
                            {session.user.role === "ADMIN" &&
                              (isEditing ? (
                                <>
                                  <Button
                                    size="sm"
                                    onClick={() => void saveReadingCorrection(row)}
                                    disabled={isSaving}
                                    aria-label="Guardar correcção"
                                  >
                                    <Save className="h-4 w-4" />
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={cancelEditingReading}
                                    disabled={isSaving}
                                    aria-label="Cancelar correcção"
                                  >
                                    <X className="h-4 w-4" />
                                  </Button>
                                </>
                              ) : (
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <span
                                      tabIndex={hasInvoice ? 0 : -1}
                                      className={
                                        hasInvoice
                                          ? "inline-flex cursor-not-allowed"
                                          : "inline-flex"
                                      }
                                    >
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        onClick={() => startEditingReading(row)}
                                        disabled={
                                          Boolean(savingReadingId) ||
                                          Boolean(generatingInvoiceId) ||
                                          hasInvoice
                                        }
                                        className={
                                          hasInvoice ? "cursor-not-allowed" : ""
                                        }
                                      >
                                        <Pencil className="mr-1 h-4 w-4" />
                                        Editar
                                      </Button>
                                    </span>
                                  </TooltipTrigger>
                                  <TooltipContent>
                                    {hasInvoice
                                      ? row.invoices.length > 0
                                        ? "Esta leitura já foi facturada e não pode ser corrigida."
                                        : "Existe uma factura emitida para este contador; não é possível associá-la com segurança a esta leitura."
                                      : "Editar leitura"}
                                  </TooltipContent>
                                </Tooltip>
                              ))}
                            {!isEditing && (
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <span
                                    tabIndex={hasInvoice ? 0 : -1}
                                    className={
                                      hasInvoice
                                        ? "inline-flex cursor-not-allowed"
                                        : "inline-flex"
                                    }
                                  >
                                    <Button
                                      size="sm"
                                      onClick={() =>
                                        void generateInvoiceForReading(row)
                                      }
                                      disabled={
                                        hasInvoice ||
                                        Boolean(generatingInvoiceId) ||
                                        Boolean(savingReadingId) ||
                                        Boolean(editingReadingId) ||
                                        isLoadingHistory
                                      }
                                      className={
                                        hasInvoice ? "cursor-not-allowed" : ""
                                      }
                                    >
                                      <Receipt className="mr-1 h-4 w-4" />
                                      {generatingInvoiceId === row.id
                                        ? "A facturar..."
                                        : "Facturar"}
                                    </Button>
                                  </span>
                                </TooltipTrigger>
                                <TooltipContent>
                                  {hasInvoice
                                    ? row.invoices.length > 0
                                      ? "Esta leitura já tem uma factura emitida."
                                      : "Existe uma factura emitida para este contador; confirme o histórico antes de facturar."
                                    : "Emitir factura para esta leitura"}
                                </TooltipContent>
                              </Tooltip>
                            )}
                          </div>
                          {isEditing && (
                            <Input
                              className="mt-2"
                              value={editingReadingNotes}
                              onChange={(event) =>
                                setEditingReadingNotes(event.target.value)
                              }
                              maxLength={2000}
                              placeholder="Notas"
                              aria-label={`Notas da leitura do contador ${row.meter.meterNumber}`}
                              onKeyDown={(event) => {
                                if (event.key === "Escape") {
                                  cancelEditingReading();
                                }
                                if (event.key === "Enter") {
                                  event.preventDefault();
                                  void saveReadingCorrection(row);
                                }
                              }}
                            />
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-neutral-medium">
              {historyPagination.total} leituras · página {historyPagination.page} de{" "}
              {Math.max(historyPagination.totalPages, 1)}
            </p>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={
                  isLoadingHistory ||
                  historyPagination.page <= 1 ||
                  Boolean(editingReadingId)
                }
                onClick={() =>
                  changeHistoryPage(historyPagination.page - 1)
                }
              >
                <ChevronLeft className="mr-1 h-4 w-4" />
                Anterior
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={
                  isLoadingHistory ||
                  historyPagination.page >= historyPagination.totalPages ||
                  Boolean(editingReadingId)
                }
                onClick={() =>
                  changeHistoryPage(historyPagination.page + 1)
                }
              >
                Seguinte
                <ChevronRight className="ml-1 h-4 w-4" />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Dialog
        open={selectedReadingNotes !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedReadingNotes(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Notas da leitura</DialogTitle>
            <DialogDescription>
              Contador {selectedReadingNotes?.meterNumber}
            </DialogDescription>
          </DialogHeader>
          <p className="whitespace-pre-wrap break-words text-sm">
            {selectedReadingNotes?.content}
          </p>
        </DialogContent>
      </Dialog>

      <Card>
        <CardHeader>
          <CardTitle>Registar Nova Leitura</CardTitle>
          <CardDescription>
            Seleccione um contador e insira a leitura actual
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="text-center py-8 text-neutral-medium">
              Carregando contadores...
            </div>
          ) : (
            <div className="space-y-6">
              {/* Meter Selection */}
              <div>
                <Label htmlFor="meter">Seleccione o Contador</Label>
                <Select
                  value={selectedMeterId}
                  onValueChange={setSelectedMeterId}
                >
                  <SelectTrigger id="meter" className="mt-2">
                    <SelectValue placeholder="Escolha um contador..." />
                  </SelectTrigger>
                  <SelectContent>
                    {meters
                      .filter((meter) => meter.status === "ACTIVE")
                      .map((meter) => (
                        <SelectItem key={meter.id} value={meter.id}>
                          {meter.meterNumber} - {meter.contract.client.name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Selected Meter Info */}
              {selectedMeter && (
                <div className="bg-primary/5 p-4 rounded-lg space-y-2">
                  <div className="grid grid-cols-2 gap-4 text-sm">
                    <div>
                      <p className="text-xs">Cliente</p>
                      <p className="font-semibold">
                        {selectedMeter.contract.client.name}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs">Número do Contador</p>
                      <p className="font-semibold">
                        {selectedMeter.meterNumber}
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-4 text-sm border-t border-primary/10 pt-3">
                    <div>
                      <p className="text-xs">Leitura Anterior</p>
                      <p className="font-semibold">
                        {selectedMeter.lastReading} m³
                      </p>
                    </div>
                    <div>
                      <p className="text-xs">Data da Última Leitura</p>
                      <p className="font-semibold">
                        {selectedMeter.lastReadingDate
                          ? new Date(
                              selectedMeter.lastReadingDate
                            ).toLocaleDateString()
                          : "Nenhuma"}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Current Reading Input */}
              <div>
                <Label htmlFor="reading">Leitura Actual (m³)</Label>
                <Input
                  id="reading"
                  type="number"
                  step="0.01"
                  value={currentReading}
                  onChange={handleReadingChange}
                  placeholder="0.00"
                  disabled={!selectedMeter}
                  min={selectedMeter?.lastReading || 0}
                  className="mt-2 focus:outline-none focus:ring-0 focus:border-none"
                />

                {selectedMeter && (
                  <p className="text-xs mt-1">
                    Mínimo: {selectedMeter.lastReading || 0} m³
                  </p>
                )}
              </div>

              {/* Calculated Values */}
              {calculatedValues && (
                <div className="space-y-3">
                  <div className="bg-secondary/10 p-4 rounded-lg space-y-3">
                    <div className="grid grid-cols-3 gap-4">
                      <div>
                        <p className="text-xs font-semibold uppercase">
                          Consumo
                        </p>
                        <p className="text-2xl font-bold text-primary">
                          {calculatedValues.consumption} m³
                        </p>
                      </div>
                      <div>
                        <p className="text-xs font-semibold uppercase">
                          Taxa Base
                        </p>
                        <p className="text-lg font-semibold">
                          {calculatedValues.baseCharge.toFixed(2)} MT
                        </p>
                      </div>
                      <div>
                        <p className="text-xs font-semibold uppercase">
                          Valor Total
                        </p>
                        <p className="text-2xl font-bold">
                          {calculatedValues.totalAmount.toFixed(2)} MT
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Notes */}
              <div>
                <Label htmlFor="notes">Notas (Opcional)</Label>
                <Input
                  id="notes"
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Adicione alguma observação se necessário"
                  disabled={!selectedMeter}
                  className="mt-2 focus:outline-none focus:ring-0 focus:border-none"
                />
              </div>

              {/* Validation Alert */}
              {selectedMeter &&
                currentReading &&
                Number.parseFloat(currentReading) <
                  selectedMeter.lastReading && (
                  <Alert variant="destructive">
                    <AlertCircle className="h-4 w-4" />
                    <AlertDescription>
                      A leitura actual não pode ser menor que a leitura anterior
                      ({selectedMeter.lastReading} m³)
                    </AlertDescription>
                  </Alert>
                )}

              {/* Submit Button */}
              <Button
                onClick={handleSubmit}
                disabled={
                  !selectedMeter ||
                  !currentReading ||
                  !calculatedValues ||
                  isSubmitting
                }
                className="w-full cursor-pointer"
                size="lg"
              >
                {isSubmitting ? "Registando..." : "Registar Leitura"}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
