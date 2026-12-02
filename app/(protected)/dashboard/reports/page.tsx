"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { useSessionData } from "@/lib/hooks/useSessionData";
import { isSuperAdminEmail } from "@/lib/super-admin";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { AlertCircle, Download, FileText, Loader2, Printer, Save, Settings2 } from "lucide-react";

type ReportType =
  | "debtors"
  | "payments"
  | "invoices"
  | "consumption"
  | "clients"
  | "notices"
  | "cutOrders";
type ReportRow = Record<string, string | number | boolean | null>;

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
  source: "AUTOMATIC" | "EXCEL_IMPORT";
  message: string | null;
  status: "PENDING" | "DELIVERED" | "RESOLVED";
  createdAt: string;
  deliveredAt: string | null;
  client: {
    id: string;
    name: string;
    phone: string;
    email: string;
    address: string;
  };
};

type CutOrder = {
  id: string;
  message: string;
  status: "PENDING" | "COMPLETED" | "CANCELED";
  createdAt: string;
  client: { id: string; name: string; phone: string };
  meter: { id: string; meterNumber: string };
};

type NoticeSettings = {
  minimumOverdueDays: number | null;
  minimumDebt: number | null;
  configuredAt: string | null;
};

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

function localDateValue(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatValue(value: unknown, column: ReportColumn) {
  if (value === null || value === undefined || value === "") return "—";
  if (column.format === "date") {
    return new Date(String(value)).toLocaleDateString("pt-MZ");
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
  const isAdmin =
    session?.user.role === "ADMIN" || isSuperAdminEmail(session?.user.email);
  const [activeReport, setActiveReport] = useState<ReportType>("debtors");
  const [from, setFrom] = useState(() => {
    const today = new Date();
    return localDateValue(new Date(today.getFullYear(), today.getMonth(), 1));
  });
  const [to, setTo] = useState(() => localDateValue(new Date()));
  const [rows, setRows] = useState<ReportRow[]>([]);
  const [notices, setNotices] = useState<CutNotice[]>([]);
  const [cutOrders, setCutOrders] = useState<CutOrder[]>([]);
  const [companyName, setCompanyName] = useState("");
  const [summary, setSummary] = useState({ count: 0, total: 0 });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [settings, setSettings] = useState<NoticeSettings | null>(null);
  const [minimumDays, setMinimumDays] = useState("1");
  const [minimumDebt, setMinimumDebt] = useState("");
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [busyNoticeId, setBusyNoticeId] = useState<string | null>(null);

  useEffect(() => {
    if (!session?.user) return;
    let active = true;

    fetch("/api/admin/reports/settings")
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Falha ao carregar configuração.");
        if (!active) return;
        const loaded = result.settings as NoticeSettings;
        setSettings(loaded);
        if (loaded.minimumOverdueDays !== null) {
          setMinimumDays(String(loaded.minimumOverdueDays));
        }
        setMinimumDebt(
          loaded.minimumDebt === null ? "" : String(loaded.minimumDebt)
        );
        setIsSettingsOpen(!loaded.configuredAt && Boolean(isAdmin));
      })
      .catch((loadError: Error) => {
        if (active) setError(loadError.message);
      });

    return () => {
      active = false;
    };
  }, [session, isAdmin]);

  useEffect(() => {
    if (!session?.user) return;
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

        const params = new URLSearchParams({ type: activeReport, from, to });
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
  }, [session, activeReport, from, to]);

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

  async function saveNoticeSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setIsSavingSettings(true);
    try {
      const response = await fetch("/api/admin/reports/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          minimumOverdueDays: minimumDays,
          minimumDebt: minimumDebt.trim() === "" ? null : minimumDebt,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível guardar a configuração.");
      setSettings(result.settings);
      setMinimumDays(String(result.settings.minimumOverdueDays));
      setMinimumDebt(
        result.settings.minimumDebt === null ? "" : String(result.settings.minimumDebt)
      );
      setIsSettingsOpen(false);
      toast.success("Critérios dos avisos guardados.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Não foi possível guardar a configuração.");
    } finally {
      setIsSavingSettings(false);
    }
  }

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
        : `relatorio-${activeReport}-${from}-${to}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  async function exportPdf() {
    if (!report) return;
    try {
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
      pdf.setTextColor(27, 44, 40);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(16);
      pdf.text(companyName, margin, 22);
      pdf.setFontSize(12);
      pdf.text(pageTitle, margin, 30);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(8);
      pdf.setTextColor(104, 119, 114);
      const period =
        activeReport === "debtors"
          ? `Situação em ${new Date().toLocaleDateString("pt-MZ")}`
          : `Período: ${from} a ${to}`;
      pdf.text(`${period} · Gerado em ${new Date().toLocaleString("pt-MZ")}`, margin, 36);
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

      pdf.save(`relatorio-${activeReport}-${from}-${to}.pdf`);
    } catch (exportError) {
      console.error("Erro ao exportar relatório PDF:", exportError);
      toast.error("Não foi possível exportar o relatório PDF.");
    }
  }

  async function printNotice(notice: CutNotice) {
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      toast.error("Permita janelas pop-up para abrir o aviso.");
      return;
    }

    setBusyNoticeId(notice.id);
    try {
      const response = await fetch("/api/admin/company");
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível carregar os dados da empresa.");

      const { jsPDF } = await import("jspdf");
      const pdf = new jsPDF({ unit: "mm", format: "a4" });
      const pageWidth = pdf.internal.pageSize.getWidth();
      const margin = 20;
      const width = pageWidth - margin * 2;
      pdf.setFillColor(31, 102, 75);
      pdf.rect(margin, 12, width, 2, "F");
      pdf.setTextColor(27, 44, 40);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(18);
      pdf.text(result.company.name, pageWidth / 2, 28, { align: "center" });
      pdf.setFont("helvetica", "normal");
      pdf.setTextColor(104, 119, 114);
      pdf.setFontSize(9);
      const contact = [result.company.address, result.company.phone, result.company.email]
        .filter(Boolean)
        .join(" · ");
      pdf.text(pdf.splitTextToSize(contact, width), pageWidth / 2, 35, { align: "center" });

      pdf.setDrawColor(218, 228, 223);
      pdf.line(margin, 48, pageWidth - margin, 48);
      pdf.setTextColor(31, 102, 75);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(20);
      const isExcelNotice = notice.source === "EXCEL_IMPORT";
      pdf.text(
        isExcelNotice ? "REGISTO IMPORTADO - AVISO DE CORTE" : "AVISO DE CORTE",
        pageWidth / 2,
        65,
        { align: "center" },
      );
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

      pdf.setFontSize(11);
      if (isExcelNotice) {
        pdf.text(
          "Mensagem importada do mapa de leituras:",
          margin,
          132,
        );
        pdf.setFillColor(239, 247, 243);
        pdf.setDrawColor(218, 228, 223);
        pdf.roundedRect(margin, 144, width, 46, 3, 3, "FD");
        pdf.setTextColor(27, 44, 40);
        pdf.text(
          pdf.splitTextToSize(notice.message ?? "Aviso de corte", width - 16),
          margin + 8,
          158,
          { lineHeightFactor: 1.5 },
        );
        pdf.setFontSize(9);
        pdf.setTextColor(104, 119, 114);
        pdf.text(
          "Registo importado do Excel; não representa valores de dívida.",
          margin,
          204,
        );
      } else {
        const message =
          "Verificámos a existência de faturas de água vencidas associadas à sua conta. Solicitamos a regularização do valor em dívida ou o contacto com a empresa para esclarecimento.";
        pdf.text(pdf.splitTextToSize(message, width), margin, 132, { lineHeightFactor: 1.5 });

        pdf.setFillColor(239, 247, 243);
        pdf.setDrawColor(218, 228, 223);
        pdf.roundedRect(margin, 154, width, 42, 3, 3, "FD");
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(8);
        pdf.setTextColor(104, 119, 114);
        pdf.text("VALOR EM DÍVIDA", margin + 8, 166);
        pdf.text("FATURAS EM ATRASO", margin + width / 2 + 5, 166);
        pdf.setTextColor(27, 44, 40);
        pdf.setFontSize(16);
        pdf.text(
          `${notice.debtAmount.toLocaleString("pt-MZ", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })} MT`,
          margin + 8,
          184
        );
        pdf.text(String(notice.overdueInvoiceCount), margin + width / 2 + 5, 184);
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(9);
        pdf.setTextColor(104, 119, 114);
        pdf.text(`Há faturas vencidas há ${notice.overdueDays} dia(s).`, margin, 210);
        pdf.text(
          "Este aviso não confirma o desligamento do serviço. Para informações, contacte a empresa.",
          margin,
          219
        );
      }
      pdf.setDrawColor(218, 228, 223);
      pdf.line(margin, 270, pageWidth - margin, 270);
      pdf.setFontSize(8);
      pdf.text(`Emitido em ${new Date(notice.createdAt).toLocaleDateString("pt-MZ")}`, pageWidth / 2, 278, {
        align: "center",
      });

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

      {isAdmin && settings && (isSettingsOpen ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Settings2 className="h-5 w-5" />Configurar avisos de corte
            </CardTitle>
            <CardDescription>
              Defina quando criar avisos automaticamente. O aviso é revisto e entregue pela equipa; o sistema nunca desliga o contador.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={saveNoticeSettings} className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
              <div className="space-y-2">
                <Label htmlFor="minimum-overdue-days">Dias mínimos em atraso</Label>
                <Input
                  id="minimum-overdue-days"
                  type="number"
                  min="1"
                  max="365"
                  required
                  value={minimumDays}
                  onChange={(event) => setMinimumDays(event.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="minimum-debt">Dívida mínima (MT), opcional</Label>
                <Input
                  id="minimum-debt"
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="Sem limite mínimo"
                  value={minimumDebt}
                  onChange={(event) => setMinimumDebt(event.target.value)}
                />
              </div>
              <Button type="submit" disabled={isSavingSettings}>
                {isSavingSettings ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                Guardar critérios
              </Button>
            </form>
            <p className="mt-3 text-xs text-neutral-medium">
              Se a dívida mínima ficar vazia, os avisos serão gerados apenas com base nos dias em atraso.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-white p-4">
          <p className="text-sm text-neutral-medium">
            Avisos após {settings.minimumOverdueDays} dia(s) em atraso
            {settings.minimumDebt !== null
              ? ` e dívida de pelo menos ${settings.minimumDebt.toLocaleString("pt-MZ")} MT`
              : " (sem limite mínimo de dívida)"}
          </p>
          <Button variant="outline" size="sm" onClick={() => setIsSettingsOpen(true)}>
            <Settings2 className="mr-2 h-4 w-4" />Editar critérios
          </Button>
        </div>
      ))}

      {!isAdmin && settings && !settings.configuredAt && (
        <Alert>
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>
            Os avisos automáticos ainda não foram configurados por um administrador.
          </AlertDescription>
        </Alert>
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
            onClick={() => setActiveReport(tab.value)}
          >
            {tab.label}
          </Button>
        ))}
      </div>

      {activeReport === "notices" ? (
        <Card>
          <CardHeader>
            <CardTitle>Avisos de corte</CardTitle>
            <CardDescription>
              Avisos gerados pelos critérios de dívida e avisos informativos
              importados do Excel. Os registos Excel não indicam dívida.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="py-8 text-center text-neutral-medium">A carregar avisos...</div>
            ) : notices.length === 0 ? (
              <div className="py-8 text-center text-neutral-medium">
                Ainda não há avisos. São criados automaticamente quando os critérios configurados são atingidos.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Cliente</TableHead>
                      <TableHead>Telefone</TableHead>
                      <TableHead>Origem / mensagem</TableHead>
                      <TableHead>Faturas</TableHead>
                      <TableHead>Dias em atraso</TableHead>
                      <TableHead>Dívida (MT)</TableHead>
                      <TableHead>Emitido</TableHead>
                      <TableHead>Estado</TableHead>
                      <TableHead className="text-right">Ações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {notices.map((notice) => (
                      <TableRow key={notice.id}>
                        <TableCell className="font-medium">{notice.client.name}</TableCell>
                        <TableCell>{notice.client.phone}</TableCell>
                        <TableCell className="min-w-52">
                          <Badge variant={notice.source === "EXCEL_IMPORT" ? "outline" : "secondary"}>
                            {notice.source === "EXCEL_IMPORT" ? "Excel" : "Automático"}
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
                        <TableCell>{new Date(notice.createdAt).toLocaleDateString("pt-MZ")}</TableCell>
                        <TableCell>
                          <Badge variant={notice.status === "PENDING" ? "destructive" : "outline"}>
                            {notice.status === "PENDING"
                              ? "Pendente"
                              : notice.status === "DELIVERED"
                                ? "Entregue"
                                : "Regularizado"}
                          </Badge>
                        </TableCell>
                        <TableCell className="space-x-2 text-right">
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={busyNoticeId === notice.id}
                            onClick={() => void printNotice(notice)}
                          >
                            {busyNoticeId === notice.id
                              ? <Loader2 className="h-4 w-4 animate-spin" />
                              : <Printer className="h-4 w-4" />}
                            <span className="sr-only">Imprimir aviso de {notice.client.name}</span>
                          </Button>
                          {notice.status === "PENDING" && (
                            <Button
                              size="sm"
                              disabled={busyNoticeId === notice.id}
                              onClick={() => void markNoticeDelivered(notice.id)}
                            >
                              Marcar entregue
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      ) : activeReport === "cutOrders" ? (
        <Card>
          <CardHeader>
            <CardTitle>Ordens de corte</CardTitle>
            <CardDescription>
              Registos operacionais importados das observações do Excel. Não
              criam facturas nem representam, por si só, uma dívida.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="py-8 text-center text-neutral-medium">
                A carregar ordens de corte...
              </div>
            ) : cutOrders.length === 0 ? (
              <div className="py-8 text-center text-neutral-medium">
                Ainda não existem ordens de corte importadas.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Cliente</TableHead>
                      <TableHead>Telefone</TableHead>
                      <TableHead>Contador</TableHead>
                      <TableHead>Mensagem do Excel</TableHead>
                      <TableHead>Registado</TableHead>
                      <TableHead>Estado</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {cutOrders.map((order) => (
                      <TableRow key={order.id}>
                        <TableCell className="font-medium">
                          {order.client.name}
                        </TableCell>
                        <TableCell>{order.client.phone}</TableCell>
                        <TableCell>{order.meter.meterNumber}</TableCell>
                        <TableCell className="min-w-56">{order.message}</TableCell>
                        <TableCell>
                          {new Date(order.createdAt).toLocaleDateString("pt-MZ")}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              order.status === "PENDING" ? "destructive" : "outline"
                            }
                          >
                            {order.status === "PENDING"
                              ? "Pendente"
                              : order.status === "COMPLETED"
                                ? "Concluída"
                                : "Cancelada"}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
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
                  <div className="flex items-center gap-2">
                    <Input
                      aria-label="Data inicial"
                      type="date"
                      value={from}
                      max={to}
                      onChange={(event) => setFrom(event.target.value)}
                    />
                    <span className="text-neutral-medium">a</span>
                    <Input
                      aria-label="Data final"
                      type="date"
                      value={to}
                      min={from}
                      max={localDateValue(new Date())}
                      onChange={(event) => setTo(event.target.value)}
                    />
                  </div>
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
              ) : rows.length === 0 ? (
                <div className="py-8 text-center text-neutral-medium">
                  Não existem registos para o período seleccionado.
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
                      {rows.map((row) => (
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
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
