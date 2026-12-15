"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import type { jsPDF } from "jspdf";
import { toast } from "sonner";
import { useSessionData } from "@/lib/hooks/useSessionData";
import { addLogoToPdf, prepareLogoForPdf } from "@/lib/pdf-logo";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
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
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Loader2,
  Plus,
  Printer,
  Scissors,
  XCircle,
} from "lucide-react";

type ReportType =
  | "debtors"
  | "payments"
  | "invoices"
  | "consumption"
  | "clients"
  | "notices"
  | "cutOrders";
type ReportRow = Record<string, string | number | boolean | string[] | null>;

type ReportColumn = {
  key: string;
  label: string;
  format?: "date" | "money" | "consumption" | "status" | "boolean";
};

type CutNotice = {
  id: string;
  debtAmount: number;
  overdueInvoiceCount: number;
  overdueDays: number;
  source: "AUTOMATIC" | "EXCEL_IMPORT" | "MANUAL";
  message: string | null;
  status: "PENDING" | "DELIVERED" | "RESOLVED" | "CANCELED";
  createdAt: string;
  deliveredAt: string | null;
  cancellationNote: string | null;
  canceledAt: string | null;
  client: {
    id: string;
    name: string;
    phone: string;
    email: string;
    address: string;
    meterNumbers: string[];
    meters: {
      id: string;
      meterNumber: string;
      status: string;
      isCurrentMeter: boolean;
    }[];
  };
  contract: { id: string; contractNumber: number } | null;
  meter: { id: string; meterNumber: string; serialNumber: string } | null;
};

type CutOrder = {
  id: string;
  message: string;
  status: "PENDING" | "COMPLETED" | "CANCELED";
  source: "AUTOMATIC" | "EXCEL_IMPORT" | "MANUAL";
  createdAt: string;
  cancellationNote: string | null;
  canceledAt: string | null;
  client: { id: string; name: string; phone: string; address: string };
  contract: { id: string; contractNumber: number };
  meter: { id: string; meterNumber: string };
};

type CutCancellationTarget =
  | { kind: "notice"; item: CutNotice }
  | { kind: "order"; item: CutOrder };

type CutOperationClient = {
  id: string;
  name: string;
  phone: string;
  address: string;
  contracts: {
    meters: {
      id: string;
      meterNumber: string;
      status: string;
      isCurrentMeter: boolean;
    }[];
  }[];
};

function formatCutOperationDate(value: string) {
  return new Date(value).toLocaleString("pt-MZ", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function escapeHtml(value: string | number | null | undefined) {
  return String(value ?? "—").replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character];
  });
}

function formatThermalCutDate(value: string | Date) {
  return new Date(value).toLocaleString("pt-MZ", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Africa/Maputo",
  });
}

function createThermalCutOperationHtml({
  companyName,
  companyLogo,
  title,
  reference,
  clientName,
  clientAddress,
  clientPhone,
  contractNumber,
  meterNumber,
  issuedAt,
  printedAt,
  printedBy,
  message,
  details,
  note,
}: {
  companyName: string;
  companyLogo: string | null;
  title: string;
  reference: string;
  clientName: string;
  clientAddress: string;
  clientPhone?: string;
  contractNumber: number | null;
  meterNumber: string;
  issuedAt: string;
  printedAt: Date;
  printedBy: string;
  message: string;
  details?: Array<{ label: string; value: string }>;
  note?: string;
}) {
  const logo = companyLogo
    ? `<img class="logo" src="${escapeHtml(companyLogo)}" alt="">`
    : "";
  const detailMarkup = details?.length
    ? `<section class="details">${details
        .map(
          ({ label, value }) =>
            `<p><strong>${escapeHtml(label)}:</strong> ${escapeHtml(value)}</p>`,
        )
        .join("")}</section>`
    : "";

  return `<!doctype html>
    <html lang="pt">
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>${escapeHtml(title)} - ${escapeHtml(reference)}</title>
        <style>
          @page { size: 58mm auto; margin: 0; }
          * { box-sizing: border-box; }
          html, body { width: 58mm; margin: 0; padding: 0; }
          body { color: #111; font: 10px/1.4 Arial, sans-serif; }
          main { width: 58mm; padding: 4mm; overflow-wrap: anywhere; }
          header { text-align: center; }
          .logo { display: block; max-width: 28mm; max-height: 16mm; object-fit: contain; margin: 0 auto 2mm; }
          h1 { margin: 0; font-size: 13px; text-transform: uppercase; }
          h2 { margin: 3mm 0 1mm; font-size: 10px; }
          .title { margin: 1mm 0; font-size: 11px; font-weight: 700; }
          .reference { margin: 1mm 0 0; color: #555; }
          hr { margin: 2.5mm 0; border: 0; border-top: 1px dashed #555; }
          p { margin: 1.5mm 0; }
          .message { white-space: pre-line; }
          .details { border-top: 1px solid #aaa; border-bottom: 1px solid #aaa; padding: 1mm 0; }
          .note { margin-top: 3mm; font-size: 8px; }
          footer { margin-top: 3mm; text-align: center; font-size: 8px; }
          @media screen { body { background: #eee; } main { margin: 10px auto; background: #fff; } }
        </style>
      </head>
      <body>
        <main>
          <header>
            ${logo}
            <h1>${escapeHtml(companyName)}</h1>
            <p class="title">${escapeHtml(title)}</p>
            <p class="reference">${escapeHtml(reference)}</p>
          </header>
          <hr>
          <section>
            <p><strong>Cliente:</strong> ${escapeHtml(clientName)}</p>
            ${clientAddress ? `<p><strong>Endereço:</strong> ${escapeHtml(clientAddress)}</p>` : ""}
            ${clientPhone ? `<p><strong>Telefone:</strong> ${escapeHtml(clientPhone)}</p>` : ""}
            <p><strong>Contrato:</strong> ${contractNumber === null ? "—" : escapeHtml(String(contractNumber).padStart(5, "0"))}</p>
            <p><strong>Contador:</strong> ${escapeHtml(meterNumber)}</p>
            <p><strong>Emitido em:</strong> ${escapeHtml(formatThermalCutDate(issuedAt))}</p>
            <p><strong>Impresso em:</strong> ${escapeHtml(formatThermalCutDate(printedAt))}</p>
            <p><strong>Impresso por:</strong> ${escapeHtml(printedBy)}</p>
          </section>
          <hr>
          <h2>Detalhes</h2>
          <p class="message">${escapeHtml(message)}</p>
          ${detailMarkup}
          ${note ? `<p class="note">${escapeHtml(note)}</p>` : ""}
          <footer>${escapeHtml(companyName)}</footer>
        </main>
      </body>
    </html>`;
}

async function printThermalHtml(printWindow: Window, html: string) {
  printWindow.document.open();
  printWindow.document.write(html);
  printWindow.document.close();
  const logo = printWindow.document.querySelector<HTMLImageElement>(".logo");
  if (logo && !logo.complete) {
    await new Promise<void>((resolve, reject) => {
      logo.addEventListener("load", () => resolve(), { once: true });
      logo.addEventListener(
        "error",
        () => reject(new Error("Não foi possível carregar o logótipo da empresa.")),
        { once: true },
      );
    });
  }
  if (logo?.complete && logo.naturalWidth === 0) {
    throw new Error("Não foi possível carregar o logótipo da empresa.");
  }
  printWindow.focus();
  printWindow.print();
}

function drawCutOperationMetadata(
  pdf: jsPDF,
  x: number,
  y: number,
  width: number,
  metadata: {
    contractNumber: number | null;
    meterNumber: string;
    issuedAt: string;
    printedAt: Date;
    printedBy: string;
  },
) {
  const halfWidth = (width - 16) / 2;
  const thirdWidth = (width - 16) / 3;
  const secondColumnX = x + 8 + halfWidth;

  pdf.setFillColor(239, 247, 243);
  pdf.setDrawColor(218, 228, 223);
  pdf.roundedRect(x, y, width, 36, 3, 3, "FD");
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(7);
  pdf.setTextColor(104, 119, 114);
  pdf.text("CONTRATO", x + 8, y + 6);
  pdf.text("CONTADOR", secondColumnX, y + 6);
  pdf.text("EMITIDO EM", x + 8, y + 20);
  pdf.text("IMPRESSO EM", x + 8 + thirdWidth, y + 20);
  pdf.text("IMPRESSO POR", x + 8 + thirdWidth * 2, y + 20);

  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9);
  pdf.setTextColor(27, 44, 40);
  pdf.text(
    metadata.contractNumber === null
      ? "—"
      : String(metadata.contractNumber).padStart(5, "0"),
    x + 8,
    y + 12,
  );
  pdf.text(metadata.meterNumber, secondColumnX, y + 12);
  pdf.setFontSize(7);
  pdf.text(formatCutOperationDate(metadata.issuedAt), x + 8, y + 26);
  pdf.text(formatCutOperationDate(metadata.printedAt.toISOString()), x + 8 + thirdWidth, y + 26);
  pdf.text(
    pdf.splitTextToSize(metadata.printedBy, thirdWidth - 4),
    x + 8 + thirdWidth * 2,
    y + 26,
  );
}

function getActiveCurrentMeters(client: CutOperationClient) {
  return client.contracts.flatMap((contract) =>
    contract.meters.filter(
      (meter) => meter.isCurrentMeter && meter.status === "ACTIVE",
    ),
  );
}

const REPORTS: Record<Exclude<ReportType, "notices" | "cutOrders">, {
  title: string;
  dateLabel: string;
  totalLabel: string;
  columns: ReportColumn[];
}> = {
  debtors: {
    title: "Clientes com valores por pagar e dias em atraso",
    dateLabel: "Situação actual de todas as faturas em atraso",
    totalLabel: "Dívida em atraso",
    columns: [
      { key: "name", label: "Cliente" },
      { key: "phone", label: "Telefone" },
      { key: "overdueInvoices", label: "Faturas em atraso" },
      { key: "overdueDays", label: "Dias em atraso" },
      { key: "oldestDueDate", label: "Vencimento mais antigo", format: "date" },
      { key: "debtAmount", label: "Dívida (MT)", format: "money" },
    ],
  },
  payments: {
    title: "Pagamentos e receitas",
    dateLabel: "Data do pagamento",
    totalLabel: "Receita recebida",
    columns: [
      { key: "date", label: "Data", format: "date" },
      { key: "receiptNumber", label: "Recibo" },
      { key: "client", label: "Cliente" },
      { key: "invoiceNumber", label: "Fatura" },
      { key: "paymentMethod", label: "Método" },
      { key: "amount", label: "Valor (MT)", format: "money" },
    ],
  },
  invoices: {
    title: "Faturas emitidas, pendentes e pagas",
    dateLabel: "Data de emissão",
    totalLabel: "Saldo por cobrar",
    columns: [
      { key: "invoiceNumber", label: "Fatura" },
      { key: "client", label: "Cliente" },
      { key: "issuedAt", label: "Emissão", format: "date" },
      { key: "status", label: "Estado", format: "status" },
      { key: "consumption", label: "Consumo (m³)", format: "consumption" },
      { key: "totalAmount", label: "Total (MT)", format: "money" },
      { key: "paidAmount", label: "Pago (MT)", format: "money" },
      { key: "remainingAmount", label: "Em dívida (MT)", format: "money" },
    ],
  },
  consumption: {
    title: "Consumo e leituras de água",
    dateLabel: "Data da leitura",
    totalLabel: "Consumo registado",
    columns: [
      { key: "date", label: "Data", format: "date" },
      { key: "client", label: "Cliente" },
      { key: "contractNumber", label: "Contrato" },
      { key: "meterNumber", label: "Contador" },
      { key: "previousReading", label: "Leitura anterior" },
      { key: "currentReading", label: "Leitura actual" },
      { key: "consumption", label: "Consumo (m³)", format: "consumption" },
    ],
  },
  clients: {
    title: "Clientes, contratos e contadores",
    dateLabel: "Data de registo",
    totalLabel: "Clientes registados",
    columns: [
      { key: "name", label: "Cliente" },
      { key: "phone", label: "Telefone" },
      { key: "email", label: "Email" },
      { key: "status", label: "Estado" },
      { key: "registeredAt", label: "Registado em", format: "date" },
      { key: "contracts", label: "Contratos" },
      { key: "activeMeters", label: "Contadores activos" },
    ],
  },
};

const REPORT_TABS: { value: ReportType; label: string }[] = [
  { value: "debtors", label: "Devedores" },
  { value: "payments", label: "Pagamentos" },
  { value: "invoices", label: "Faturas" },
  { value: "consumption", label: "Consumo" },
  { value: "clients", label: "Clientes" },
  { value: "notices", label: "Avisos de corte" },
  { value: "cutOrders", label: "Ordens de corte" },
];

const REPORT_PAGE_SIZE = 10;

function localDateValue(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function defaultReportDateRange() {
  const today = new Date();
  return {
    from: localDateValue(new Date(today.getFullYear(), today.getMonth(), 1)),
    to: localDateValue(today),
  };
}

function isReportType(value: string | null): value is ReportType {
  return REPORT_TABS.some((tab) => tab.value === value);
}

function isValidDateValue(value: string | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function hasReportDateRange(type: ReportType) {
  return type !== "debtors" && type !== "notices" && type !== "cutOrders";
}

function updateReportsUrl(
  type: ReportType,
  from: string,
  to: string,
  search = "",
) {
  const params = new URLSearchParams(window.location.search);
  params.set("type", type);
  params.delete("page");
  if (hasReportDateRange(type)) {
    params.set("from", from);
    params.set("to", to);
  } else {
    params.delete("from");
    params.delete("to");
  }
  if (search.trim()) params.set("search", search.trim());
  else params.delete("search");

  const url = new URL(window.location.href);
  url.search = params.toString();
  window.history.replaceState(window.history.state, "", url);
}

function matchesSearch(search: string, ...values: unknown[]) {
  const normalize = (value: string) =>
    value
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLocaleLowerCase();
  const term = normalize(search.trim());
  if (!term) return true;

  return values
    .flatMap((value) => (Array.isArray(value) ? value : [value]))
    .some((value) => normalize(String(value ?? "")).includes(term));
}

function ReportPagination({
  page,
  total,
  onPageChange,
  disabled,
}: {
  page: number;
  total: number;
  onPageChange: (page: number) => void;
  disabled?: boolean;
}) {
  const totalPages = Math.ceil(total / REPORT_PAGE_SIZE);
  if (totalPages <= 1) return null;

  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-neutral-medium">
        {total} registos · página {page} de {totalPages}
      </p>
      <div className="flex gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          <ChevronLeft className="mr-1 h-4 w-4" />
          Anterior
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          Seguinte
          <ChevronRight className="ml-1 h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

function formatValue(value: unknown, column: ReportColumn) {
  if (value === null || value === undefined || value === "") return "—";
  if (column.format === "date") {
    return new Date(String(value)).toLocaleDateString("pt-MZ");
  }
  if (column.key === "paymentMethod") {
    const labels: Record<string, string> = {
      CASH: "Dinheiro",
      CARD: "Cartão",
      BANK_TRANSFER: "Transferência bancária",
      EMOLA: "e-Mola",
      MPESA: "M-Pesa",
    };
    const method = String(value).toUpperCase();
    return labels[method] ?? String(value);
  }
  if (column.format === "money") {
    return Number(value).toLocaleString("pt-MZ", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }
  if (column.format === "consumption") {
    return `${Number(value).toLocaleString("pt-MZ")} m³`;
  }
  if (column.format === "boolean") return value ? "Sim" : "Não";
  if (column.format === "status") {
    const labels: Record<string, string> = {
      PENDING: "Pendente",
      OVERDUE: "Em atraso",
      PAID: "Paga",
      CANCELED: "Cancelada",
    };
    return labels[String(value)] ?? String(value);
  }
  return String(value);
}

function csvEscape(value: string) {
  return `"${value.replaceAll('"', '""')}"`;
}

export default function ReportsPage() {
  const { data: session } = useSessionData();
  const userId = session?.user?.id;
  const [activeReport, setActiveReport] = useState<ReportType>("debtors");
  const [dateRange, setDateRange] = useState(defaultReportDateRange);
  const [appliedDateRange, setAppliedDateRange] = useState(defaultReportDateRange);
  const [currentPage, setCurrentPage] = useState(1);
  const [isUrlInitialized, setIsUrlInitialized] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [rows, setRows] = useState<ReportRow[]>([]);
  const [notices, setNotices] = useState<CutNotice[]>([]);
  const [cutOrders, setCutOrders] = useState<CutOrder[]>([]);
  const [cutOperationClients, setCutOperationClients] = useState<CutOperationClient[]>([]);
  const [areCutOperationClientsLoaded, setAreCutOperationClientsLoaded] = useState(false);
  const [isLoadingCutOperationClients, setIsLoadingCutOperationClients] = useState(false);
  const [manualNoticeDialogOpen, setManualNoticeDialogOpen] = useState(false);
  const [manualOrderDialogOpen, setManualOrderDialogOpen] = useState(false);
  const [isCreatingCutOperation, setIsCreatingCutOperation] = useState(false);
  const [cutOperationClientId, setCutOperationClientId] = useState("");
  const [cutOperationMeterId, setCutOperationMeterId] = useState("");
  const [cutOperationMessage, setCutOperationMessage] = useState("");
  const [cutClientSearch, setCutClientSearch] = useState("");
  const [busyCutOrderId, setBusyCutOrderId] = useState<string | null>(null);
  const [companyName, setCompanyName] = useState("");
  const [summary, setSummary] = useState({ count: 0, total: 0 });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyNoticeId, setBusyNoticeId] = useState<string | null>(null);
  const [cutConfirmationNotice, setCutConfirmationNotice] =
    useState<CutNotice | null>(null);
  const [cutConfirmationOrder, setCutConfirmationOrder] =
    useState<CutOrder | null>(null);
  const [selectedCutMeterId, setSelectedCutMeterId] = useState("");
  const [cutCancellationTarget, setCutCancellationTarget] =
    useState<CutCancellationTarget | null>(null);
  const [cancellationNote, setCancellationNote] = useState("");
  const [isCancellingCutOperation, setIsCancellingCutOperation] =
    useState(false);

  const { from, to } = dateRange;
  const { from: appliedFrom, to: appliedTo } = appliedDateRange;

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const typeParam = params.get("type");
    const reportType = isReportType(typeParam)
      ? typeParam
      : "debtors";
    const defaults = defaultReportDateRange();
    const fromParam = params.get("from");
    const toParam = params.get("to");
    let initialRange = {
      from: isValidDateValue(fromParam) ? fromParam : defaults.from,
      to: isValidDateValue(toParam) ? toParam : defaults.to,
    };

    if (initialRange.from > initialRange.to) initialRange = defaults;

    setActiveReport(reportType);
    setDateRange(initialRange);
    setAppliedDateRange(initialRange);
    const initialSearch = params.get("search")?.trim() ?? "";
    setSearchTerm(initialSearch);
    setCurrentPage(1);
    updateReportsUrl(
      reportType,
      initialRange.from,
      initialRange.to,
      initialSearch,
    );
    setIsUrlInitialized(true);
  }, []);

  useEffect(() => {
    if (!isUrlInitialized || !userId) return;
    let active = true;
    setIsLoading(true);
    setError("");

    const load = async () => {
      try {
        if (activeReport === "notices") {
          const response = await fetch("/api/admin/reports/notices");
          const result = await response.json();
          if (!response.ok) throw new Error(result.error || "Falha ao carregar avisos.");
          if (active) setNotices(result.notices);
          return;
        }
        if (activeReport === "cutOrders") {
          const response = await fetch("/api/admin/reports/cut-orders");
          const result = await response.json();
          if (!response.ok) throw new Error(result.error || "Falha ao carregar ordens.");
          if (active) setCutOrders(result.orders);
          return;
        }

        const params = new URLSearchParams({
          type: activeReport,
          from: appliedFrom,
          to: appliedTo,
        });
        const response = await fetch(`/api/admin/reports?${params}`);
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Falha ao gerar relatório.");
        if (!active) return;
        setRows(result.rows);
        setSummary(result.summary);
        setCompanyName(result.companyName);
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Falha ao carregar relatório.");
      } finally {
        if (active) setIsLoading(false);
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, [isUrlInitialized, userId, activeReport, appliedFrom, appliedTo]);

  async function loadCutOperationClients() {
    if (areCutOperationClientsLoaded) return;
    setIsLoadingCutOperationClients(true);
    try {
      const response = await fetch("/api/admin/clients?all=true");
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "Não foi possível carregar os clientes.");
      }
      setCutOperationClients(result.clients ?? []);
      setAreCutOperationClientsLoaded(true);
    } finally {
      setIsLoadingCutOperationClients(false);
    }
  }

  function resetCutOperationForm() {
    setCutOperationClientId("");
    setCutOperationMeterId("");
    setCutOperationMessage("");
    setCutClientSearch("");
  }

  function openManualNoticeDialog() {
    resetCutOperationForm();
    setManualNoticeDialogOpen(true);
    void loadCutOperationClients().catch((loadError) => {
      toast.error(
        loadError instanceof Error
          ? loadError.message
          : "Não foi possível carregar os clientes.",
      );
    });
  }

  function openManualOrderDialog() {
    resetCutOperationForm();
    setManualOrderDialogOpen(true);
    void loadCutOperationClients().catch((loadError) => {
      toast.error(
        loadError instanceof Error
          ? loadError.message
          : "Não foi possível carregar os clientes.",
      );
    });
  }

  async function createManualNotice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsCreatingCutOperation(true);
    try {
      const response = await fetch("/api/admin/reports/notices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId: cutOperationClientId,
          meterId: cutOperationMeterId,
          message: cutOperationMessage,
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "Não foi possível emitir o aviso.");
      }
      setNotices((current) => [result.notice, ...current]);
      setCurrentPage(1);
      setManualNoticeDialogOpen(false);
      resetCutOperationForm();
      toast.success("Aviso de corte emitido.");
    } catch (createError) {
      toast.error(
        createError instanceof Error
          ? createError.message
          : "Não foi possível emitir o aviso.",
      );
    } finally {
      setIsCreatingCutOperation(false);
    }
  }

  async function createManualCutOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsCreatingCutOperation(true);
    try {
      const response = await fetch("/api/admin/reports/cut-orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId: cutOperationClientId,
          meterId: cutOperationMeterId,
          message: cutOperationMessage,
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "Não foi possível emitir a ordem.");
      }
      setCutOrders((current) => [result.order, ...current]);
      setCurrentPage(1);
      setManualOrderDialogOpen(false);
      resetCutOperationForm();
      toast.success("Ordem de corte emitida. Confirme o corte após desligar o contador.");
    } catch (createError) {
      toast.error(
        createError instanceof Error
          ? createError.message
          : "Não foi possível emitir a ordem.",
      );
    } finally {
      setIsCreatingCutOperation(false);
    }
  }

  function selectReport(type: ReportType) {
    if (hasReportDateRange(type) && from > to) {
      toast.error("A data inicial não pode ser posterior à data final.");
      return;
    }

    setActiveReport(type);
    setCurrentPage(1);
    if (hasReportDateRange(type)) {
      setAppliedDateRange(dateRange);
      updateReportsUrl(type, from, to, searchTerm);
    } else {
      updateReportsUrl(type, appliedFrom, appliedTo, searchTerm);
    }
  }

  function applyDateFilter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (from > to) {
      toast.error("A data inicial não pode ser posterior à data final.");
      return;
    }

    setAppliedDateRange(dateRange);
    setCurrentPage(1);
    updateReportsUrl(activeReport, from, to, searchTerm);
  }

  function updateSearch(value: string) {
    setSearchTerm(value);
    setCurrentPage(1);
    updateReportsUrl(activeReport, appliedFrom, appliedTo, value);
  }

  const report =
    activeReport === "notices" || activeReport === "cutOrders"
      ? null
      : REPORTS[activeReport];
  const reportTotal = useMemo(() => {
    if (!report) return "";
    if (activeReport === "clients") return summary.count.toLocaleString("pt-MZ");
    const suffix = activeReport === "consumption" ? " m³" : " MT";
    return `${summary.total.toLocaleString("pt-MZ", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}${suffix}`;
  }, [activeReport, report, summary]);

  const filteredRows = rows.filter((row) =>
    matchesSearch(
      searchTerm,
      row.name,
      row.client,
      row.meterNumber,
      row.meterNumbers,
    ),
  );
  const filteredNotices = notices.filter((notice) =>
    matchesSearch(
      searchTerm,
      notice.client.name,
      notice.client.meterNumbers,
    ),
  );
  const filteredCutOrders = cutOrders.filter((order) =>
    matchesSearch(
      searchTerm,
      order.client.name,
      order.meter.meterNumber,
    ),
  );
  const visibleRows = filteredRows.slice(
    (currentPage - 1) * REPORT_PAGE_SIZE,
    currentPage * REPORT_PAGE_SIZE,
  );
  const visibleNotices = filteredNotices.slice(
    (currentPage - 1) * REPORT_PAGE_SIZE,
    currentPage * REPORT_PAGE_SIZE,
  );
  const visibleCutOrders = filteredCutOrders.slice(
    (currentPage - 1) * REPORT_PAGE_SIZE,
    currentPage * REPORT_PAGE_SIZE,
  );
  const cutOperationClientsWithActiveMeters = useMemo(
    () =>
      cutOperationClients.filter(
        (client) => getActiveCurrentMeters(client).length > 0,
      ),
    [cutOperationClients],
  );
  const filteredCutOperationClients = cutOperationClientsWithActiveMeters.filter(
    (client) =>
      matchesSearch(
        cutClientSearch,
        client.name,
        getActiveCurrentMeters(client).map((meter) => meter.meterNumber),
      ),
  );
  const selectedCutOperationClient =
    cutOperationClientsWithActiveMeters.find(
      (client) => client.id === cutOperationClientId,
    ) ?? null;
  const visibleCutOperationClients = selectedCutOperationClient &&
    !filteredCutOperationClients.some(
      (client) => client.id === selectedCutOperationClient.id,
    )
    ? [selectedCutOperationClient, ...filteredCutOperationClients]
    : filteredCutOperationClients;
  const selectedCutOperationMeters = selectedCutOperationClient
    ? getActiveCurrentMeters(selectedCutOperationClient)
    : [];

  function exportCsv() {
    if (!report) return;
    const lines = [
      report.columns.map((column) => csvEscape(column.label)).join(";"),
      ...rows.map((row) =>
        report.columns
          .map((column) => csvEscape(formatValue(row[column.key], column)))
          .join(";")
      ),
    ];
    const blob = new Blob(["\uFEFF", lines.join("\r\n")], {
      type: "text/csv;charset=utf-8",
    });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download =
      activeReport === "debtors"
        ? `relatorio-${activeReport}-${localDateValue(new Date())}.csv`
        : `relatorio-${activeReport}-${appliedFrom}-${appliedTo}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  async function exportPdf() {
    if (!report) return;
    try {
      const companyResponse = await fetch("/api/admin/company");
      const companyData = await companyResponse.json();
      if (!companyResponse.ok) {
        throw new Error(companyData.error || "Não foi possível carregar o logótipo da empresa.");
      }
      const companyLogo = await prepareLogoForPdf(companyData.company.logo);
      const { jsPDF } = await import("jspdf");
      const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const margin = 12;
      const contentWidth = pageWidth - margin * 2;
      const columnWidth = contentWidth / report.columns.length;

    const drawHeader = (pageTitle: string) => {
      pdf.setFillColor(31, 102, 75);
      pdf.rect(margin, 10, contentWidth, 2, "F");
      addLogoToPdf(pdf, companyLogo, {
        x: margin,
        y: 13,
        width: 18,
        height: 14,
      });
      const brandX = companyLogo ? margin + 22 : margin;
      pdf.setTextColor(27, 44, 40);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(16);
      pdf.text(companyName, brandX, 22);
      pdf.setFontSize(12);
      pdf.text(pageTitle, brandX, 30);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(8);
      pdf.setTextColor(104, 119, 114);
      const period =
        activeReport === "debtors"
          ? `Situação em ${new Date().toLocaleDateString("pt-MZ")}`
          : `Período: ${appliedFrom} a ${appliedTo}`;
      pdf.text(`${period} · Gerado em ${new Date().toLocaleString("pt-MZ")}`, brandX, 36);
      pdf.setFillColor(239, 247, 243);
      pdf.rect(margin, 42, contentWidth, 10, "F");
      pdf.setFont("helvetica", "bold");
      pdf.setTextColor(27, 44, 40);
      report.columns.forEach((column, index) => {
        const header = pdf.splitTextToSize(column.label, columnWidth - 3);
        pdf.text(header, margin + index * columnWidth + 1.5, 48);
      });
      return 57;
    };

      let y = drawHeader(report.title);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(7.5);
      rows.forEach((row, rowIndex) => {
        const cells = report.columns.map((column) =>
          pdf.splitTextToSize(formatValue(row[column.key], column), columnWidth - 3)
        );
        const lineCount = Math.max(...cells.map((cell) => cell.length), 1);
        const rowHeight = Math.max(9, lineCount * 3.7 + 4);
        if (y + rowHeight > pageHeight - 14) {
          pdf.addPage();
          y = drawHeader(report.title);
          pdf.setFont("helvetica", "normal");
          pdf.setFontSize(7.5);
        }
        if (rowIndex % 2 === 0) {
          pdf.setFillColor(249, 251, 250);
          pdf.rect(margin, y - 5, contentWidth, rowHeight, "F");
        }
        pdf.setTextColor(45, 55, 51);
        cells.forEach((cell, index) => {
          pdf.text(cell, margin + index * columnWidth + 1.5, y);
        });
        y += rowHeight;
      });

      pdf.save(`relatorio-${activeReport}-${appliedFrom}-${appliedTo}.pdf`);
    } catch (exportError) {
      console.error("Erro ao exportar relatório PDF:", exportError);
      toast.error(
        exportError instanceof Error
          ? exportError.message
          : "Não foi possível exportar o relatório PDF.",
      );
    }
  }

  async function printNotice(notice: CutNotice, format: "a4" | "thermal") {
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      toast.error("Permita janelas pop-up para abrir o aviso.");
      return;
    }

    const printedAt = new Date();
    const printedBy =
      session?.user?.name?.trim() || session?.user?.email || "Utilizador autenticado";
    setBusyNoticeId(notice.id);
    try {
      const response = await fetch("/api/admin/company");
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível carregar os dados da empresa.");
      const companyLogo = await prepareLogoForPdf(result.company.logo);

      if (format === "thermal") {
        const automaticNotice = notice.source === "AUTOMATIC";
        const message = automaticNotice
          ? "Informamos formalmente que existem faturas de água vencidas associadas ao contrato e ao contador identificados neste aviso. Solicitamos a regularização do valor em dívida ou o contacto imediato com a empresa para esclarecimento e negociação."
          : `Informamos que a presente comunicação constitui aviso formal de corte do abastecimento associado ao contrato indicado. ${notice.message?.trim() || "Solicitamos a regularização da situação pendente e o contacto com a empresa."}`;
        await printThermalHtml(
          printWindow,
          createThermalCutOperationHtml({
            companyName: result.company.name,
            companyLogo,
            title: "Aviso de corte",
            reference: `Aviso ${notice.id.slice(-8).toUpperCase()}`,
            clientName: notice.client.name,
            clientAddress: notice.client.address,
            clientPhone: notice.client.phone,
            contractNumber: notice.contract?.contractNumber ?? null,
            meterNumber: notice.meter?.meterNumber ?? "—",
            issuedAt: notice.createdAt,
            printedAt,
            printedBy,
            message,
            details: automaticNotice
              ? [
                  {
                    label: "Valor em dívida",
                    value: `${notice.debtAmount.toLocaleString("pt-MZ", {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })} MT`,
                  },
                  { label: "Facturas em atraso", value: String(notice.overdueInvoiceCount) },
                  { label: "Dias em atraso", value: String(notice.overdueDays) },
                ]
              : undefined,
            note: automaticNotice
              ? "Este aviso não confirma o desligamento do serviço. Para informações, contacte a empresa."
              : undefined,
          }),
        );
        toast.success("Aviso térmico carregado para impressão");
        return;
      }

      const { jsPDF } = await import("jspdf");
      const pdf = new jsPDF({ unit: "mm", format: "a4" });
      const pageWidth = pdf.internal.pageSize.getWidth();
      const margin = 20;
      const width = pageWidth - margin * 2;
      pdf.setFillColor(31, 102, 75);
      pdf.rect(margin, 12, width, 2, "F");
      addLogoToPdf(pdf, companyLogo, {
        x: margin,
        y: 15,
        width: 19,
        height: 16,
      });
      const brandX = companyLogo ? margin + 24 : margin;
      pdf.setTextColor(27, 44, 40);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(18);
      pdf.text(result.company.name, brandX, 28);
      pdf.setFont("helvetica", "normal");
      pdf.setTextColor(104, 119, 114);
      pdf.setFontSize(9);
      const contact = [result.company.address, result.company.phone, result.company.email]
        .filter(Boolean)
        .join(" · ");
      if (contact) {
        pdf.text(pdf.splitTextToSize(contact, width - (brandX - margin)), brandX, 35);
      }

      pdf.setDrawColor(218, 228, 223);
      pdf.line(margin, 48, pageWidth - margin, 48);
      pdf.setTextColor(31, 102, 75);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(20);
      pdf.text("AVISO DE CORTE", pageWidth / 2, 65, { align: "center" });
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(9);
      pdf.setTextColor(104, 119, 114);
      pdf.text(`Aviso ${notice.id.slice(-8).toUpperCase()}`, pageWidth / 2, 72, { align: "center" });

      pdf.setTextColor(27, 44, 40);
      pdf.setFontSize(11);
      pdf.text("Exmo.(a) Senhor(a),", margin, 94);
      pdf.setFont("helvetica", "bold");
      pdf.text(notice.client.name, margin, 104);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(10);
      const address = [notice.client.address, notice.client.phone, notice.client.email]
        .filter(Boolean)
        .join(" · ");
      if (address) pdf.text(pdf.splitTextToSize(address, width), margin, 111);
      drawCutOperationMetadata(pdf, margin, 120, width, {
        contractNumber: notice.contract?.contractNumber ?? null,
        meterNumber: notice.meter?.meterNumber ?? "—",
        issuedAt: notice.createdAt,
        printedAt,
        printedBy,
      });

      pdf.setFontSize(11);
      if (notice.source !== "AUTOMATIC") {
        const messageLines = pdf.splitTextToSize(
          `Informamos que a presente comunicação constitui aviso formal de corte do abastecimento associado ao contrato indicado. ${notice.message?.trim() || "Solicitamos a regularização da situação pendente e o contacto com a empresa."}`,
          width - 16,
        );
        const lineHeight = 4.8;
        const firstPageTop = 168;
        const continuationTop = 84;
        const bottomLimit = 255;
        const firstPageLineLimit = Math.floor(
          (bottomLimit - firstPageTop - 13) / lineHeight,
        );
        const continuationLineLimit = Math.floor(
          (bottomLimit - continuationTop - 13) / lineHeight,
        );
        const messageChunks: string[][] = [
          messageLines.slice(0, firstPageLineLimit),
        ];
        for (
          let offset = firstPageLineLimit;
          offset < messageLines.length;
          offset += continuationLineLimit
        ) {
          messageChunks.push(
            messageLines.slice(offset, offset + continuationLineLimit),
          );
        }

        messageChunks.forEach((lines, index) => {
          let boxTop = firstPageTop;
          if (index > 0) {
            pdf.addPage();
            pdf.setFillColor(31, 102, 75);
            pdf.rect(margin, 12, width, 2, "F");
            addLogoToPdf(pdf, companyLogo, {
              x: margin,
              y: 15,
              width: 19,
              height: 16,
            });
            const continuationBrandX = companyLogo ? margin + 24 : margin;
            pdf.setTextColor(27, 44, 40);
            pdf.setFont("helvetica", "bold");
            pdf.setFontSize(16);
            pdf.text(result.company.name, continuationBrandX, 28);
            pdf.setDrawColor(218, 228, 223);
            pdf.line(margin, 48, pageWidth - margin, 48);
            pdf.setTextColor(31, 102, 75);
            pdf.setFontSize(13);
            pdf.text("AVISO DE CORTE · CONTINUAÇÃO", margin, 62);
            pdf.setTextColor(27, 44, 40);
            pdf.setFont("helvetica", "normal");
            pdf.setFontSize(10);
            pdf.text(`Cliente: ${notice.client.name}`, margin, 71);
            boxTop = continuationTop;
          }

          pdf.setTextColor(104, 119, 114);
          pdf.setFont("helvetica", "bold");
          pdf.setFontSize(8);
          pdf.text("DETALHES DO AVISO", margin, boxTop - 6);
          const boxHeight = Math.max(38, lines.length * lineHeight + 13);
          pdf.setFillColor(239, 247, 243);
          pdf.setDrawColor(218, 228, 223);
          pdf.roundedRect(margin, boxTop, width, boxHeight, 3, 3, "FD");
          pdf.setTextColor(27, 44, 40);
          pdf.setFont("helvetica", "normal");
          pdf.setFontSize(10);
          pdf.text(lines, margin + 8, boxTop + 10, { lineHeightFactor: 1.35 });
        });
      } else {
        const message =
          "Informamos formalmente que existem faturas de água vencidas associadas ao contrato e ao contador identificados neste aviso. Solicitamos a regularização do valor em dívida ou o contacto imediato com a empresa para esclarecimento e negociação.";
        pdf.text(pdf.splitTextToSize(message, width), margin, 168, { lineHeightFactor: 1.5 });

        pdf.setFillColor(239, 247, 243);
        pdf.setDrawColor(218, 228, 223);
        pdf.roundedRect(margin, 190, width, 42, 3, 3, "FD");
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(8);
        pdf.setTextColor(104, 119, 114);
        pdf.text("VALOR EM DÍVIDA", margin + 8, 202);
        pdf.text("FATURAS EM ATRASO", margin + width / 2 + 5, 202);
        pdf.setTextColor(27, 44, 40);
        pdf.setFontSize(16);
        pdf.text(
          `${notice.debtAmount.toLocaleString("pt-MZ", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })} MT`,
          margin + 8,
          220
        );
        pdf.text(String(notice.overdueInvoiceCount), margin + width / 2 + 5, 220);
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(9);
        pdf.setTextColor(104, 119, 114);
        pdf.text(`Há faturas vencidas há ${notice.overdueDays} dia(s).`, margin, 244);
        pdf.text(
          "Este aviso não confirma o desligamento do serviço. Para informações, contacte a empresa.",
          margin,
          253
        );
      }
      const pageCount = pdf.getNumberOfPages();
      for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
        pdf.setPage(pageNumber);
        pdf.setDrawColor(218, 228, 223);
        pdf.line(margin, 270, pageWidth - margin, 270);
        pdf.setTextColor(104, 119, 114);
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(8);
        pdf.text(
          `Página ${pageNumber} de ${pageCount}`,
          pageWidth - margin,
          278,
          { align: "right" },
        );
      }

      pdf.autoPrint({ variant: "javascript" });
      printWindow.location.href = URL.createObjectURL(pdf.output("blob"));
    } catch (printError) {
      printWindow.close();
      toast.error(
        printError instanceof Error
          ? printError.message
          : "Não foi possível gerar o aviso."
      );
    } finally {
      setBusyNoticeId(null);
    }
  }

  async function printCutOrder(order: CutOrder, format: "a4" | "thermal") {
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      toast.error("Permita janelas pop-up para abrir a ordem de corte.");
      return;
    }

    const printedAt = new Date();
    const printedBy =
      session?.user?.name?.trim() || session?.user?.email || "Utilizador autenticado";
    setBusyCutOrderId(order.id);
    try {
      const response = await fetch("/api/admin/company");
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "Não foi possível carregar os dados da empresa.");
      }
      const companyLogo = await prepareLogoForPdf(result.company.logo);
      if (format === "thermal") {
        const professionalMessage =
          `Ordem formal relativa ao contrato n.º ${String(order.contract.contractNumber).padStart(5, "0")} e ao contador n.º ${order.meter.meterNumber}. ` +
          `Instruções: ${order.message} ` +
          "A execução desta ordem depende da confirmação física do desligamento pelo responsável autorizado.";
        await printThermalHtml(
          printWindow,
          createThermalCutOperationHtml({
            companyName: result.company.name,
            companyLogo,
            title: "Ordem de corte",
            reference: `Ordem ${order.id.slice(-8).toUpperCase()}`,
            clientName: order.client.name,
            clientAddress: order.client.address,
            clientPhone: order.client.phone,
            contractNumber: order.contract.contractNumber,
            meterNumber: order.meter.meterNumber,
            issuedAt: order.createdAt,
            printedAt,
            printedBy,
            message: professionalMessage,
          }),
        );
        toast.success("Ordem de corte térmica carregada para impressão");
        return;
      }
      const { jsPDF } = await import("jspdf");
      const pdf = new jsPDF({ unit: "mm", format: "a4" });
      const pageWidth = pdf.internal.pageSize.getWidth();
      const margin = 20;
      const width = pageWidth - margin * 2;
      const brandX = companyLogo ? margin + 24 : margin;

      const drawHeader = (continued: boolean) => {
        pdf.setFillColor(31, 102, 75);
        pdf.rect(margin, 12, width, 2, "F");
        addLogoToPdf(pdf, companyLogo, {
          x: margin,
          y: 15,
          width: 19,
          height: 16,
        });
        pdf.setTextColor(27, 44, 40);
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(18);
        pdf.text(result.company.name, brandX, 28);
        const contact = [
          result.company.address,
          result.company.phone,
          result.company.email,
        ]
          .filter(Boolean)
          .join(" · ");
        if (contact) {
          pdf.setFont("helvetica", "normal");
          pdf.setTextColor(104, 119, 114);
          pdf.setFontSize(9);
          pdf.text(
            pdf.splitTextToSize(contact, width - (brandX - margin)),
            brandX,
            35,
          );
        }
        pdf.setDrawColor(218, 228, 223);
        pdf.line(margin, 48, pageWidth - margin, 48);
        pdf.setTextColor(31, 102, 75);
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(continued ? 13 : 20);
        pdf.text(
          continued ? "ORDEM DE CORTE · CONTINUAÇÃO" : "ORDEM DE CORTE",
          continued ? margin : pageWidth / 2,
          continued ? 62 : 65,
          continued ? undefined : { align: "center" },
        );
        if (continued) {
          pdf.setTextColor(27, 44, 40);
          pdf.setFont("helvetica", "normal");
          pdf.setFontSize(10);
          pdf.text(
            `${order.client.name} · Contrato ${String(order.contract.contractNumber).padStart(5, "0")} · Contador ${order.meter.meterNumber}`,
            margin,
            71,
          );
        } else {
          pdf.setTextColor(104, 119, 114);
          pdf.setFont("helvetica", "normal");
          pdf.setFontSize(9);
          pdf.text(
            `Ordem ${order.id.slice(-8).toUpperCase()}`,
            pageWidth / 2,
            72,
            { align: "center" },
          );
          pdf.setTextColor(27, 44, 40);
          pdf.setFont("helvetica", "bold");
          pdf.setFontSize(8);
          pdf.text("CLIENTE", margin, 94);
          pdf.setFontSize(12);
          pdf.text(order.client.name, margin, 102);
          const clientInfo = [order.client.address, order.client.phone]
            .filter(Boolean)
            .join(" · ");
          if (clientInfo) {
            pdf.setFont("helvetica", "normal");
            pdf.setTextColor(104, 119, 114);
            pdf.setFontSize(9);
            pdf.text(pdf.splitTextToSize(clientInfo, width), margin, 109);
          }

          drawCutOperationMetadata(pdf, margin, 120, width, {
            contractNumber: order.contract.contractNumber,
            meterNumber: order.meter.meterNumber,
            issuedAt: order.createdAt,
            printedAt,
            printedBy,
          });
        }
      };

      const professionalMessage =
        `Ordem formal relativa ao contrato n.º ${String(order.contract.contractNumber).padStart(5, "0")} e ao contador n.º ${order.meter.meterNumber}. ` +
        `Instruções: ${order.message} ` +
        "A execução desta ordem depende da confirmação física do desligamento pelo responsável autorizado.";
      const messageLines = pdf.splitTextToSize(professionalMessage, width - 16);
      const firstPageBoxTop = 168;
      const firstPageLineLimit = Math.floor((255 - firstPageBoxTop - 13) / 4.8);
      const continuationLineLimit = 31;
      const messageChunks = [
        messageLines.slice(0, firstPageLineLimit),
      ];
      for (
        let offset = firstPageLineLimit;
        offset < messageLines.length;
        offset += continuationLineLimit
      ) {
        messageChunks.push(
          messageLines.slice(offset, offset + continuationLineLimit),
        );
      }

      drawHeader(false);
      messageChunks.forEach((lines, index) => {
        if (index > 0) {
          pdf.addPage();
          drawHeader(true);
        }
        const boxTop = index === 0 ? firstPageBoxTop : 82;
        pdf.setTextColor(104, 119, 114);
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(8);
        pdf.text("MOTIVO / INSTRUÇÕES", margin, boxTop - 6);
        const boxHeight = Math.max(38, lines.length * 4.8 + 13);
        pdf.setFillColor(239, 247, 243);
        pdf.setDrawColor(218, 228, 223);
        pdf.roundedRect(margin, boxTop, width, boxHeight, 3, 3, "FD");
        pdf.setTextColor(27, 44, 40);
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(10);
        pdf.text(lines, margin + 8, boxTop + 10, { lineHeightFactor: 1.35 });
      });

      for (let pageNumber = 1; pageNumber <= pdf.getNumberOfPages(); pageNumber += 1) {
        pdf.setPage(pageNumber);
        pdf.setDrawColor(218, 228, 223);
        pdf.line(margin, 270, pageWidth - margin, 270);
        pdf.setTextColor(104, 119, 114);
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(8);
        pdf.text(
          `Página ${pageNumber} de ${pdf.getNumberOfPages()}`,
          pageWidth - margin,
          278,
          { align: "right" },
        );
      }

      pdf.autoPrint({ variant: "javascript" });
      printWindow.location.href = URL.createObjectURL(pdf.output("blob"));
    } catch (printError) {
      printWindow.close();
      toast.error(
        printError instanceof Error
          ? printError.message
          : "Não foi possível gerar a ordem de corte.",
      );
    } finally {
      setBusyCutOrderId(null);
    }
  }

  async function markNoticeDelivered(noticeId: string) {
    setBusyNoticeId(noticeId);
    try {
      const response = await fetch("/api/admin/reports/notices", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: noticeId, action: "mark-delivered" }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível actualizar o aviso.");
      setNotices((current) =>
        current.map((notice) =>
          notice.id === noticeId
            ? { ...notice, status: "DELIVERED", deliveredAt: new Date().toISOString() }
            : notice
        )
      );
      toast.success("Aviso marcado como entregue.");
    } catch (updateError) {
      toast.error(updateError instanceof Error ? updateError.message : "Erro ao actualizar aviso.");
    } finally {
      setBusyNoticeId(null);
    }
  }

  function openCutConfirmation(notice: CutNotice) {
    const firstActiveMeter = notice.client.meters.find(
      (meter) => meter.isCurrentMeter && meter.status === "ACTIVE",
    );
    setSelectedCutMeterId(firstActiveMeter?.id ?? "");
    setCutConfirmationNotice(notice);
  }

  function openCutOrderConfirmation(order: CutOrder) {
    setCutConfirmationOrder(order);
  }

  function openCutCancellation(target: CutCancellationTarget) {
    setCancellationNote("");
    setCutCancellationTarget(target);
  }

  async function cancelCutOperation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const target = cutCancellationTarget;
    if (!target) return;
    const note = cancellationNote.trim();
    if (!note) {
      toast.error("A nota de cancelamento é obrigatória.");
      return;
    }

    setIsCancellingCutOperation(true);
    try {
      const isNotice = target.kind === "notice";
      const response = await fetch(
        isNotice
          ? "/api/admin/reports/notices"
          : "/api/admin/reports/cut-orders",
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "cancel",
            id: target.item.id,
            note,
          }),
        },
      );
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "Não foi possível cancelar o registo.");
      }

      if (isNotice) {
        setNotices((current) =>
          current.map((notice) =>
            notice.id === target.item.id
              ? {
                  ...notice,
                  status: "CANCELED",
                  cancellationNote: result.cancellationNote,
                  canceledAt: result.canceledAt,
                }
              : notice,
          ),
        );
      } else {
        setCutOrders((current) =>
          current.map((order) =>
            order.id === target.item.id
              ? {
                  ...order,
                  status: "CANCELED",
                  cancellationNote: result.cancellationNote,
                  canceledAt: result.canceledAt,
                }
              : order,
          ),
        );
      }

      setCutCancellationTarget(null);
      setCancellationNote("");
      toast.success(
        isNotice ? "Aviso cancelado com nota." : "Ordem cancelada com nota.",
      );
    } catch (cancelError) {
      toast.error(
        cancelError instanceof Error
          ? cancelError.message
          : "Não foi possível cancelar o registo.",
      );
    } finally {
      setIsCancellingCutOperation(false);
    }
  }

  async function confirmCutOrder() {
    if (!cutConfirmationOrder) return;
    setBusyNoticeId(cutConfirmationOrder.id);
    try {
      const response = await fetch("/api/admin/reports/cut-orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: cutConfirmationOrder.id,
          action: "confirm-cut",
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "Não foi possível confirmar o corte.");
      }
      setCutOrders((current) =>
        current.map((order) =>
          order.id === cutConfirmationOrder.id
            ? { ...order, status: "COMPLETED" }
            : order,
        ),
      );
      setCutConfirmationOrder(null);
      toast.success(
        "Corte confirmado. O contador foi marcado como inactivo.",
      );
    } catch (cutError) {
      toast.error(
        cutError instanceof Error
          ? cutError.message
          : "Não foi possível confirmar o corte.",
      );
    } finally {
      setBusyNoticeId(null);
    }
  }

  async function confirmMeterCut() {
    if (!cutConfirmationNotice || !selectedCutMeterId) return;

    setBusyNoticeId(cutConfirmationNotice.id);
    try {
      const response = await fetch("/api/admin/reports/notices", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: cutConfirmationNotice.id,
          meterId: selectedCutMeterId,
          action: "confirm-cut",
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "Não foi possível confirmar o corte.");
      }

      setNotices((current) =>
        current.map((notice) =>
          notice.id === cutConfirmationNotice.id
            ? {
                ...notice,
                client: {
                  ...notice.client,
                  meters: notice.client.meters.map((meter) =>
                    meter.id === selectedCutMeterId
                      ? { ...meter, status: "INACTIVE" }
                      : meter,
                  ),
                },
              }
            : notice,
        ),
      );
      setCutConfirmationNotice(null);
      setSelectedCutMeterId("");
      toast.success("Corte confirmado; o contador foi marcado como inactivo.");
    } catch (cutError) {
      toast.error(
        cutError instanceof Error
          ? cutError.message
          : "Não foi possível confirmar o corte.",
      );
    } finally {
      setBusyNoticeId(null);
    }
  }

  return (
    <div className="space-y-6 p-4 sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-neutral-dark">Relatórios</h1>
          <p className="mt-2 text-neutral-medium">
            Acompanhe dívidas, pagamentos, faturação, consumo e clientes.
          </p>
        </div>
        {activeReport !== "notices" && (
          <div className="flex gap-2">
            <Button variant="outline" onClick={exportCsv} disabled={isLoading || rows.length === 0}>
              <Download className="mr-2 h-4 w-4" />CSV
            </Button>
            <Button onClick={() => void exportPdf()} disabled={isLoading || rows.length === 0}>
              <FileText className="mr-2 h-4 w-4" />PDF
            </Button>
          </div>
        )}
      </div>

      {activeReport === "notices" && (
        <Card>
          <CardHeader>
            <CardTitle>Critérios de avisos e ordens de corte</CardTitle>
            <CardDescription>
              Os prazos e o valor mínimo para avisos são configurados nas
              definições da empresa. Os avisos continuam a ser entregues pela
              equipa e as ordens não desligam o contador automaticamente.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <a
              href="/dashboard/company"
              className="text-sm font-medium text-primary underline"
            >
              Abrir definições da empresa
            </a>
          </CardContent>
        </Card>
      )}

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="flex gap-2 overflow-x-auto pb-1">
        {REPORT_TABS.map((tab) => (
          <Button
            key={tab.value}
            variant={activeReport === tab.value ? "default" : "outline"}
            size="sm"
            className="shrink-0"
            onClick={() => selectReport(tab.value)}
          >
            {tab.label}
          </Button>
        ))}
      </div>

      <div className="max-w-md space-y-2">
        <Label htmlFor="report-search">Pesquisar por nome ou número de contador</Label>
        <Input
          id="report-search"
          value={searchTerm}
          onChange={(event) => updateSearch(event.target.value)}
          placeholder="Nome do cliente ou número do contador..."
        />
      </div>

      {activeReport === "notices" ? (
        <Card>
          <CardHeader>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <CardTitle>Avisos de corte</CardTitle>
                <CardDescription>
                  Emita avisos manuais, acompanhe os automáticos e confirme o
                  desligamento depois de o aviso ser entregue.
                </CardDescription>
              </div>
              <Button onClick={openManualNoticeDialog}>
                <Plus className="mr-2 h-4 w-4" />
                Emitir aviso manual
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="py-8 text-center text-neutral-medium">A carregar avisos...</div>
            ) : filteredNotices.length === 0 ? (
              <div className="py-8 text-center text-neutral-medium">
                {searchTerm
                  ? "Não foram encontrados avisos para esta pesquisa."
                  : "Ainda não há avisos. São criados automaticamente quando os critérios configurados são atingidos."}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Cliente</TableHead>
                      <TableHead>Telefone</TableHead>
                      <TableHead>Contrato</TableHead>
                      <TableHead>Contador</TableHead>
                      <TableHead>Origem / mensagem</TableHead>
                      <TableHead>Faturas</TableHead>
                      <TableHead>Dias em atraso</TableHead>
                      <TableHead>Dívida (MT)</TableHead>
                      <TableHead>Emitido em</TableHead>
                      <TableHead>Estado</TableHead>
                      <TableHead className="text-right">Ações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {visibleNotices.map((notice) => (
                      <TableRow key={notice.id}>
                        <TableCell className="font-medium">{notice.client.name}</TableCell>
                        <TableCell>{notice.client.phone}</TableCell>
                        <TableCell>
                          {notice.contract
                            ? String(notice.contract.contractNumber).padStart(5, "0")
                            : "—"}
                        </TableCell>
                        <TableCell>{notice.meter?.meterNumber ?? "—"}</TableCell>
                        <TableCell className="min-w-52">
                          <Badge variant={notice.source === "EXCEL_IMPORT" ? "outline" : "secondary"}>
                            {notice.source === "EXCEL_IMPORT"
                              ? "Excel"
                              : notice.source === "MANUAL"
                                ? "Manual"
                                : "Automático"}
                          </Badge>
                          {notice.message && (
                            <div className="mt-1 text-sm">{notice.message}</div>
                          )}
                        </TableCell>
                        <TableCell>
                          {notice.source === "EXCEL_IMPORT"
                            ? "—"
                            : notice.overdueInvoiceCount}
                        </TableCell>
                        <TableCell>
                          {notice.source === "EXCEL_IMPORT"
                            ? "—"
                            : notice.overdueDays}
                        </TableCell>
                        <TableCell className="font-semibold">
                          {notice.source === "EXCEL_IMPORT"
                            ? "—"
                            : notice.debtAmount.toLocaleString("pt-MZ", {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}
                        </TableCell>
                        <TableCell>{formatCutOperationDate(notice.createdAt)}</TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              notice.status === "PENDING"
                                ? "destructive"
                                : notice.status === "DELIVERED" || notice.status === "RESOLVED"
                                  ? "secondary"
                                  : "outline"
                            }
                          >
                            {notice.status === "PENDING"
                              ? "Pendente"
                              : notice.status === "DELIVERED"
                                ? "Entregue"
                                : notice.status === "RESOLVED"
                                  ? "Regularizado"
                                  : "Cancelado"}
                          </Badge>
                          {notice.status === "CANCELED" && notice.cancellationNote && (
                            <p className="mt-1 max-w-64 whitespace-normal text-xs text-neutral-medium">
                              Nota: {notice.cancellationNote}
                            </p>
                          )}
                        </TableCell>
                        <TableCell className="space-x-2 text-right">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={busyNoticeId === notice.id}
                                aria-label={`Escolher formato para imprimir aviso de ${notice.client.name}`}
                              >
                                {busyNoticeId === notice.id
                                  ? <Loader2 className="h-4 w-4 animate-spin" />
                                  : <Printer className="h-4 w-4" />}
                                <span className="sr-only">Imprimir aviso de {notice.client.name}</span>
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onSelect={() => void printNotice(notice, "a4")}>
                                Imprimir aviso A4
                              </DropdownMenuItem>
                              <DropdownMenuItem onSelect={() => void printNotice(notice, "thermal")}>
                                Imprimir aviso térmico (58 mm)
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                          {notice.status === "PENDING" && (
                            <Button
                              size="sm"
                              disabled={busyNoticeId === notice.id}
                              onClick={() => void markNoticeDelivered(notice.id)}
                            >
                              Marcar entregue
                            </Button>
                          )}
                          {(notice.status === "PENDING" ||
                            notice.status === "DELIVERED") && (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={busyNoticeId === notice.id}
                              onClick={() =>
                                openCutCancellation({ kind: "notice", item: notice })
                              }
                            >
                              <XCircle className="mr-1 h-4 w-4" />
                              Cancelar
                            </Button>
                          )}
                          {notice.source !== "EXCEL_IMPORT" &&
                            notice.status === "DELIVERED" &&
                            notice.client.meters.some(
                              (meter) =>
                                meter.isCurrentMeter && meter.status === "ACTIVE",
                            ) && (
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={busyNoticeId === notice.id}
                                onClick={() => openCutConfirmation(notice)}
                              >
                                Confirmar corte
                              </Button>
                            )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
            {!isLoading && (
              <ReportPagination
                page={currentPage}
                total={filteredNotices.length}
                onPageChange={setCurrentPage}
              />
            )}
          </CardContent>
        </Card>
      ) : activeReport === "cutOrders" ? (
        <Card>
          <CardHeader>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <CardTitle>Ordens de corte</CardTitle>
                <CardDescription>
                  Emita ordens manuais e confirme aqui o corte somente depois
                  de o contador ser fisicamente desligado.
                </CardDescription>
              </div>
              <Button onClick={openManualOrderDialog}>
                <Scissors className="mr-2 h-4 w-4" />
                Emitir ordem manual
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="py-8 text-center text-neutral-medium">
                A carregar ordens de corte...
              </div>
            ) : filteredCutOrders.length === 0 ? (
              <div className="py-8 text-center text-neutral-medium">
                Não existem ordens de corte para esta pesquisa.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Cliente</TableHead>
                      <TableHead>Telefone</TableHead>
                      <TableHead>Contrato</TableHead>
                      <TableHead>Contador</TableHead>
                      <TableHead>Motivo / instruções</TableHead>
                      <TableHead>Origem</TableHead>
                      <TableHead>Emitido em</TableHead>
                      <TableHead>Estado</TableHead>
                      <TableHead className="text-right">Ações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {visibleCutOrders.map((order) => (
                      <TableRow key={order.id}>
                        <TableCell className="font-medium">
                          {order.client.name}
                        </TableCell>
                        <TableCell>{order.client.phone}</TableCell>
                        <TableCell>{String(order.contract.contractNumber).padStart(5, "0")}</TableCell>
                        <TableCell>{order.meter.meterNumber}</TableCell>
                        <TableCell className="min-w-56">{order.message}</TableCell>
                        <TableCell>
                          <Badge
                            variant={order.source === "MANUAL" ? "secondary" : "outline"}
                          >
                            {order.source === "AUTOMATIC"
                              ? "Automática"
                              : order.source === "MANUAL"
                                ? "Manual"
                                : "Excel"}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          {formatCutOperationDate(order.createdAt)}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              order.status === "PENDING"
                                ? "destructive"
                                : order.status === "COMPLETED"
                                  ? "secondary"
                                  : "outline"
                            }
                          >
                            {order.status === "PENDING"
                              ? "Pendente"
                              : order.status === "COMPLETED"
                                ? "Concluída"
                                : "Cancelada"}
                          </Badge>
                          {order.status === "CANCELED" && order.cancellationNote && (
                            <p className="mt-1 max-w-64 whitespace-normal text-xs text-neutral-medium">
                                Nota: {order.cancellationNote}
                            </p>
                          )}
                        </TableCell>
                        <TableCell className="space-x-2 text-right">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={busyCutOrderId === order.id}
                                aria-label={`Escolher formato para imprimir ordem de ${order.client.name}`}
                              >
                                {busyCutOrderId === order.id
                                  ? <Loader2 className="h-4 w-4 animate-spin" />
                                  : <Printer className="h-4 w-4" />}
                                <span className="sr-only">
                                  Imprimir ordem de {order.client.name}
                                </span>
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onSelect={() => void printCutOrder(order, "a4")}>
                                Imprimir ordem A4
                              </DropdownMenuItem>
                              <DropdownMenuItem onSelect={() => void printCutOrder(order, "thermal")}>
                                Imprimir ordem térmica (58 mm)
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                          {order.status === "PENDING" && (
                            <>
                              <Button
                                size="sm"
                                disabled={busyNoticeId === order.id}
                                onClick={() => openCutOrderConfirmation(order)}
                              >
                                Confirmar corte
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={busyNoticeId === order.id}
                                onClick={() =>
                                  openCutCancellation({ kind: "order", item: order })
                                }
                              >
                                <XCircle className="mr-1 h-4 w-4" />
                                Cancelar
                              </Button>
                            </>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
            {!isLoading && (
              <ReportPagination
                page={currentPage}
                total={filteredCutOrders.length}
                onPageChange={setCurrentPage}
              />
            )}
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Registos no relatório</CardDescription>
                <CardTitle>{summary.count.toLocaleString("pt-MZ")}</CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>{report?.totalLabel}</CardDescription>
                <CardTitle>{reportTotal || "0"}</CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>
                  {activeReport === "debtors" ? "Data de referência" : "Período"}
                </CardDescription>
                {activeReport === "debtors" ? (
                  <CardTitle className="text-base">
                    {new Date().toLocaleDateString("pt-MZ")}
                  </CardTitle>
                ) : (
                  <form onSubmit={applyDateFilter} className="space-y-3">
                    <div className="flex items-end gap-2">
                      <div className="space-y-1">
                        <Label htmlFor="report-date-from">Data inicial</Label>
                        <Input
                          id="report-date-from"
                          type="date"
                          value={from}
                          max={to}
                          onChange={(event) =>
                            setDateRange((current) => ({
                              ...current,
                              from: event.target.value,
                            }))
                          }
                        />
                      </div>
                      <span className="pb-2 text-neutral-medium">a</span>
                      <div className="space-y-1">
                        <Label htmlFor="report-date-to">Data final</Label>
                        <Input
                          id="report-date-to"
                          type="date"
                          value={to}
                          min={from}
                          max={localDateValue(new Date())}
                          onChange={(event) =>
                            setDateRange((current) => ({
                              ...current,
                              to: event.target.value,
                            }))
                          }
                        />
                      </div>
                    </div>
                    <Button type="submit" size="sm" disabled={isLoading}>
                      Filtrar
                    </Button>
                  </form>
                )}
              </CardHeader>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>{report?.title}</CardTitle>
              <CardDescription>{report?.dateLabel} · {companyName}</CardDescription>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <div className="py-8 text-center text-neutral-medium">A gerar relatório...</div>
              ) : filteredRows.length === 0 ? (
                <div className="py-8 text-center text-neutral-medium">
                  Não existem registos para a pesquisa e período seleccionados.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        {report?.columns.map((column) => (
                          <TableHead key={column.key}>{column.label}</TableHead>
                        ))}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {visibleRows.map((row) => (
                        <TableRow key={String(row.id)}>
                          {report?.columns.map((column) => (
                            <TableCell key={column.key}>
                              {formatValue(row[column.key], column)}
                            </TableCell>
                          ))}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
              {!isLoading && (
                <ReportPagination
                  page={currentPage}
                  total={filteredRows.length}
                  onPageChange={setCurrentPage}
                />
              )}
            </CardContent>
          </Card>
        </>
      )}

      <Dialog
        open={manualNoticeDialogOpen}
        onOpenChange={(open) => {
          setManualNoticeDialogOpen(open);
          if (!open) resetCutOperationForm();
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Emitir aviso de corte</DialogTitle>
            <DialogDescription>
              O aviso fica pendente até ser impresso e marcado como entregue.
              A entrega não desliga automaticamente o contador.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={createManualNotice} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="manual-notice-client-search">Pesquisar cliente ou contador</Label>
              <Input
                id="manual-notice-client-search"
                value={cutClientSearch}
                onChange={(event) => setCutClientSearch(event.target.value)}
                placeholder="Nome do cliente ou número do contador..."
              />
              <Label htmlFor="manual-notice-client">Cliente</Label>
              <select
                id="manual-notice-client"
                className="h-10 w-full rounded-md border border-neutral-300 bg-background px-3 text-sm"
                value={cutOperationClientId}
                disabled={isLoadingCutOperationClients}
                onChange={(event) => {
                  const clientId = event.target.value;
                  const client = cutOperationClientsWithActiveMeters.find(
                    (item) => item.id === clientId,
                  );
                  setCutOperationClientId(clientId);
                  setCutOperationMeterId(
                    client ? getActiveCurrentMeters(client)[0]?.id ?? "" : "",
                  );
                }}
              >
                <option value="">
                  {isLoadingCutOperationClients
                    ? "A carregar clientes..."
                    : "Seleccione um cliente"}
                </option>
                {visibleCutOperationClients.map((client) => (
                  <option key={client.id} value={client.id}>
                    {client.name} · {getActiveCurrentMeters(client)
                      .map((meter) => meter.meterNumber)
                      .join(", ")}
                  </option>
                ))}
              </select>
              {!isLoadingCutOperationClients &&
                cutOperationClientsWithActiveMeters.length === 0 && (
                  <p className="text-sm text-neutral-medium">
                    Não existem clientes com contadores activos.
                  </p>
                )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="manual-notice-meter">Contador</Label>
              <select
                id="manual-notice-meter"
                className="h-10 w-full rounded-md border border-neutral-300 bg-background px-3 text-sm"
                value={cutOperationMeterId}
                disabled={!selectedCutOperationMeters.length}
                onChange={(event) => setCutOperationMeterId(event.target.value)}
              >
                <option value="">Seleccione um contador</option>
                {selectedCutOperationMeters.map((meter) => (
                  <option key={meter.id} value={meter.id}>
                    {meter.meterNumber}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="manual-notice-message">Mensagem do aviso</Label>
              <Textarea
                id="manual-notice-message"
                value={cutOperationMessage}
                onChange={(event) => setCutOperationMessage(event.target.value)}
                maxLength={2000}
                rows={5}
                required
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setManualNoticeDialogOpen(false)}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={
                  isLoadingCutOperationClients ||
                  isCreatingCutOperation ||
                  !cutOperationClientId ||
                  !cutOperationMeterId ||
                  !cutOperationMessage.trim()
                }
              >
                {isCreatingCutOperation ? "A emitir..." : "Emitir aviso"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={manualOrderDialogOpen}
        onOpenChange={(open) => {
          setManualOrderDialogOpen(open);
          if (!open) resetCutOperationForm();
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Emitir ordem de corte</DialogTitle>
            <DialogDescription>
              A ordem não altera o estado do contador. Registe o corte apenas
              depois de o desligamento físico estar concluído.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={createManualCutOrder} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="manual-order-client-search">Pesquisar cliente ou contador</Label>
              <Input
                id="manual-order-client-search"
                value={cutClientSearch}
                onChange={(event) => setCutClientSearch(event.target.value)}
                placeholder="Nome do cliente ou número do contador..."
              />
              <Label htmlFor="manual-order-client">Cliente</Label>
              <select
                id="manual-order-client"
                className="h-10 w-full rounded-md border border-neutral-300 bg-background px-3 text-sm"
                value={cutOperationClientId}
                disabled={isLoadingCutOperationClients}
                onChange={(event) => {
                  const clientId = event.target.value;
                  const client = cutOperationClientsWithActiveMeters.find(
                    (item) => item.id === clientId,
                  );
                  setCutOperationClientId(clientId);
                  setCutOperationMeterId(
                    client ? getActiveCurrentMeters(client)[0]?.id ?? "" : "",
                  );
                }}
              >
                <option value="">
                  {isLoadingCutOperationClients
                    ? "A carregar clientes..."
                    : "Seleccione um cliente"}
                </option>
                {visibleCutOperationClients.map((client) => (
                  <option key={client.id} value={client.id}>
                    {client.name} · {getActiveCurrentMeters(client)
                      .map((meter) => meter.meterNumber)
                      .join(", ")}
                  </option>
                ))}
              </select>
              {!isLoadingCutOperationClients &&
                cutOperationClientsWithActiveMeters.length === 0 && (
                  <p className="text-sm text-neutral-medium">
                    Não existem clientes com contadores activos.
                  </p>
                )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="manual-order-meter">Contador</Label>
              <select
                id="manual-order-meter"
                className="h-10 w-full rounded-md border border-neutral-300 bg-background px-3 text-sm"
                value={cutOperationMeterId}
                disabled={!selectedCutOperationMeters.length}
                onChange={(event) => setCutOperationMeterId(event.target.value)}
              >
                <option value="">Seleccione um contador</option>
                {selectedCutOperationMeters.map((meter) => (
                  <option key={meter.id} value={meter.id}>
                    {meter.meterNumber}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="manual-order-message">Motivo / instruções</Label>
              <Textarea
                id="manual-order-message"
                value={cutOperationMessage}
                onChange={(event) => setCutOperationMessage(event.target.value)}
                maxLength={2000}
                rows={5}
                required
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setManualOrderDialogOpen(false)}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={
                  isLoadingCutOperationClients ||
                  isCreatingCutOperation ||
                  !cutOperationClientId ||
                  !cutOperationMeterId ||
                  !cutOperationMessage.trim()
                }
              >
                {isCreatingCutOperation ? "A emitir..." : "Emitir ordem"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={cutConfirmationOrder !== null}
        onOpenChange={(open) => {
          if (!open) setCutConfirmationOrder(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmar corte efectuado</DialogTitle>
            <DialogDescription>
              Confirme apenas depois de desligar fisicamente o contador{" "}
              {cutConfirmationOrder?.meter.meterNumber} de{" "}
              {cutConfirmationOrder?.client.name}. Esta acção marca o contador
              como inactivo.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setCutConfirmationOrder(null)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={
                !cutConfirmationOrder ||
                busyNoticeId === cutConfirmationOrder?.id
              }
              onClick={() => void confirmCutOrder()}
            >
              {busyNoticeId === cutConfirmationOrder?.id
                ? "A confirmar..."
                : "Confirmar corte"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={cutCancellationTarget !== null}
        onOpenChange={(open) => {
          if (!open && !isCancellingCutOperation) {
            setCutCancellationTarget(null);
            setCancellationNote("");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Cancelar{" "}
              {cutCancellationTarget?.kind === "notice"
                ? "aviso de corte"
                : "ordem de corte"}
            </DialogTitle>
            <DialogDescription>
              O cancelamento exige uma nota e ficará registado no histórico.
            </DialogDescription>
          </DialogHeader>
          {cutCancellationTarget && (
            <form onSubmit={cancelCutOperation} className="space-y-4">
              <p className="text-sm text-neutral-medium">
                {cutCancellationTarget.item.client.name}
                {cutCancellationTarget.kind === "order" &&
                  ` · Contador ${cutCancellationTarget.item.meter.meterNumber}`}
              </p>
              <div className="space-y-2">
                <Label htmlFor="cut-cancellation-note">Nota obrigatória</Label>
                <Textarea
                  id="cut-cancellation-note"
                  value={cancellationNote}
                  onChange={(event) => setCancellationNote(event.target.value)}
                  maxLength={1000}
                  rows={4}
                  required
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={isCancellingCutOperation}
                  onClick={() => {
                    setCutCancellationTarget(null);
                    setCancellationNote("");
                  }}
                >
                  Voltar
                </Button>
                <Button
                  type="submit"
                  disabled={
                    isCancellingCutOperation || !cancellationNote.trim()
                  }
                >
                  {isCancellingCutOperation ? "A cancelar..." : "Confirmar cancelamento"}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={cutConfirmationNotice !== null}
        onOpenChange={(open) => {
          if (!open) {
            setCutConfirmationNotice(null);
            setSelectedCutMeterId("");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmar corte</DialogTitle>
            <DialogDescription>
              Escolha o contador de {cutConfirmationNotice?.client.name} que foi
              desligado. O seu estado passará a inactivo.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="cut-meter">Contador</Label>
            <select
              id="cut-meter"
              className="h-10 w-full rounded-md border border-neutral-300 bg-background px-3 text-sm"
              value={selectedCutMeterId}
              onChange={(event) => setSelectedCutMeterId(event.target.value)}
            >
              <option value="" disabled>
                Seleccione um contador
              </option>
              {cutConfirmationNotice?.client.meters
                .filter(
                  (meter) =>
                    meter.isCurrentMeter && meter.status === "ACTIVE",
                )
                .map((meter) => (
                  <option key={meter.id} value={meter.id}>
                    {meter.meterNumber}
                  </option>
                ))}
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setCutConfirmationNotice(null);
                setSelectedCutMeterId("");
              }}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={
                !selectedCutMeterId ||
                busyNoticeId === cutConfirmationNotice?.id
              }
              onClick={() => void confirmMeterCut()}
            >
              {busyNoticeId === cutConfirmationNotice?.id
                ? "A confirmar..."
                : "Confirmar corte"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
