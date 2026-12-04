"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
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
  Activity,
  BellRing,
  CircleDollarSign,
  FileWarning,
  Gauge,
  Loader2,
  Scissors,
  Users,
} from "lucide-react";

type DashboardData = {
  companyName: string;
  period: { from: string; to: string; grouping: "day" | "month" };
  kpis: {
    totalClients: number;
    activeMeters: number;
    outstandingInvoiceCount: number;
    outstandingAmount: number;
    overdueInvoiceCount: number;
    revenueInPeriod: number;
    activeNotices: number;
    pendingOrders: number;
    completedOrders: number;
    canceledOrders: number;
  };
  trend: { label: string; invoiced: number; received: number }[];
  invoiceStatuses: { status: string; count: number }[];
  notices: {
    id: string;
    source: string;
    status: string;
    message: string | null;
    debtAmount: number;
    createdAt: string;
    cancellationNote: string | null;
    canceledAt: string | null;
    client: { id: string; name: string };
  }[];
  cutOrders: {
    id: string;
    source: string;
    message: string;
    status: string;
    createdAt: string;
    cancellationNote: string | null;
    canceledAt: string | null;
    client: { id: string; name: string };
    meter: { meterNumber: string };
  }[];
};

type DateRange = { from: string; to: string };

const PIE_COLORS = ["#16834f", "#eab308", "#f97316", "#94a3b8"];

function localDateValue(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function defaultDateRange(): DateRange {
  const today = new Date();
  return {
    from: localDateValue(new Date(today.getFullYear(), today.getMonth(), 1)),
    to: localDateValue(today),
  };
}

function isValidDate(value: string | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}

function formatMoney(value: number) {
  return `${value.toLocaleString("pt-MZ", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} MT`;
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString("pt-MZ");
}

function noticeStatusLabel(status: string) {
  switch (status) {
    case "PENDING":
      return "Pendente";
    case "DELIVERED":
      return "Entregue";
    case "RESOLVED":
      return "Regularizado";
    case "CANCELED":
      return "Cancelado";
    default:
      return status;
  }
}

function orderStatusLabel(status: string) {
  switch (status) {
    case "PENDING":
      return "Pendente";
    case "COMPLETED":
      return "Concluída";
    case "CANCELED":
      return "Cancelada";
    default:
      return status;
  }
}

function statusBadgeVariant(status: string): "default" | "secondary" | "destructive" | "outline" {
  if (status === "PENDING") return "destructive";
  if (status === "DELIVERED" || status === "COMPLETED" || status === "RESOLVED") {
    return "secondary";
  }
  return "outline";
}

export default function DashboardOverview() {
  const [draftRange, setDraftRange] = useState<DateRange>({ from: "", to: "" });
  const [appliedRange, setAppliedRange] = useState<DateRange>({ from: "", to: "" });
  const [isInitialized, setIsInitialized] = useState(false);
  const [data, setData] = useState<DashboardData | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const fallback = defaultDateRange();
    const fromParam = params.get("from");
    const toParam = params.get("to");
    let initialRange = {
      from: isValidDate(fromParam) ? fromParam : fallback.from,
      to: isValidDate(toParam) ? toParam : fallback.to,
    };
    if (initialRange.from > initialRange.to) initialRange = fallback;
    setDraftRange(initialRange);
    setAppliedRange(initialRange);
    const url = new URL(window.location.href);
    url.searchParams.set("from", initialRange.from);
    url.searchParams.set("to", initialRange.to);
    window.history.replaceState(window.history.state, "", url);
    setIsInitialized(true);
  }, []);

  useEffect(() => {
    if (!isInitialized) return;
    const controller = new AbortController();
    const loadDashboard = async () => {
      setIsLoading(true);
      setError("");
      try {
        const query = new URLSearchParams(appliedRange);
        const response = await fetch(`/api/admin/dashboard?${query}`, {
          signal: controller.signal,
        });
        const result = await response.json();
        if (!response.ok) {
          throw new Error(result.error || "Não foi possível carregar o dashboard.");
        }
        setData(result);
      } catch (loadError) {
        if (controller.signal.aborted) return;
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Não foi possível carregar o dashboard.",
        );
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    };

    void loadDashboard();
    return () => controller.abort();
  }, [appliedRange, isInitialized, retryCount]);

  function applyDateRange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draftRange.from || !draftRange.to || draftRange.from > draftRange.to) {
      setError("Indique um intervalo de datas válido.");
      return;
    }

    setAppliedRange(draftRange);
    const url = new URL(window.location.href);
    url.searchParams.set("from", draftRange.from);
    url.searchParams.set("to", draftRange.to);
    window.history.replaceState(window.history.state, "", url);
  }

  const kpis = data?.kpis;
  const metricCards = kpis
    ? [
        {
          label: "Total de clientes",
          value: kpis.totalClients.toLocaleString("pt-MZ"),
          detail: "Registados na empresa",
          icon: Users,
          color: "text-sky-600",
        },
        {
          label: "Contadores activos",
          value: kpis.activeMeters.toLocaleString("pt-MZ"),
          detail: "Contadores actuais activos",
          icon: Gauge,
          color: "text-blue-600",
        },
        {
          label: "Faturas por cobrar",
          value: formatMoney(kpis.outstandingAmount),
          detail: `${kpis.outstandingInvoiceCount} faturas em aberto`,
          icon: FileWarning,
          color: "text-amber-600",
        },
        {
          label: "Faturas em atraso",
          value: kpis.overdueInvoiceCount.toLocaleString("pt-MZ"),
          detail: "Com saldo por cobrar",
          icon: Activity,
          color: "text-orange-600",
        },
        {
          label: "Receita no período",
          value: formatMoney(kpis.revenueInPeriod),
          detail: `${formatDate(data.period.from)} – ${formatDate(data.period.to)}`,
          icon: CircleDollarSign,
          color: "text-emerald-600",
        },
        {
          label: "Avisos de corte activos",
          value: kpis.activeNotices.toLocaleString("pt-MZ"),
          detail: "Pendentes ou entregues",
          icon: BellRing,
          color: "text-rose-600",
        },
        {
          label: "Ordens pendentes",
          value: kpis.pendingOrders.toLocaleString("pt-MZ"),
          detail: "Aguardam execução ou cancelamento",
          icon: Scissors,
          color: "text-violet-600",
        },
        {
          label: "Ordens concluídas",
          value: kpis.completedOrders.toLocaleString("pt-MZ"),
          detail: `${kpis.canceledOrders} canceladas`,
          icon: Activity,
          color: "text-teal-600",
        },
      ]
    : [];

  const showEmptyState = !isLoading && !error && data !== null;

  return (
    <div className="space-y-6 p-4 sm:p-8">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-3xl font-bold text-neutral-dark">Painel</h1>
          <p className="mt-2 text-neutral-medium">
            Visão operacional e financeira de {data?.companyName ?? "AquaFlow"}.
          </p>
        </div>
        <form
          onSubmit={applyDateRange}
          className="flex flex-wrap items-end gap-3 rounded-lg border bg-white p-3"
        >
          <div className="space-y-1">
            <Label htmlFor="dashboard-date-from">Data inicial</Label>
            <Input
              id="dashboard-date-from"
              type="date"
              value={draftRange.from}
              max={draftRange.to || undefined}
              onChange={(event) =>
                setDraftRange((current) => ({ ...current, from: event.target.value }))
              }
              required
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="dashboard-date-to">Data final</Label>
            <Input
              id="dashboard-date-to"
              type="date"
              value={draftRange.to}
              min={draftRange.from || undefined}
              max={localDateValue(new Date())}
              onChange={(event) =>
                setDraftRange((current) => ({ ...current, to: event.target.value }))
              }
              required
            />
          </div>
          <Button type="submit" disabled={!isInitialized || isLoading}>
            {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Aplicar período
          </Button>
        </form>
      </header>

      <p className="text-sm text-neutral-medium">
        Os gráficos, receitas e listas respeitam o período seleccionado. Os
        indicadores de clientes, contadores, faturas em aberto e estados de corte
        mostram a situação actual da empresa.
      </p>

      {error && (
        <Alert variant="destructive">
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            <span>{error}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setRetryCount((count) => count + 1)}
            >
              Tentar novamente
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {isLoading && !data ? (
        <div className="flex min-h-48 items-center justify-center gap-2 text-neutral-medium">
          <Loader2 className="h-5 w-5 animate-spin" />
          A carregar os dados do painel...
        </div>
      ) : (
        <>
          {metricCards.length > 0 && (
            <section
              aria-label="Indicadores principais"
              className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
            >
              {metricCards.map((metric) => {
                const Icon = metric.icon;
                return (
                  <Card key={metric.label}>
                    <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-2">
                      <CardTitle className="text-sm font-medium">
                        {metric.label}
                      </CardTitle>
                      <Icon className={`h-5 w-5 ${metric.color}`} aria-hidden />
                    </CardHeader>
                    <CardContent>
                      <div className="text-2xl font-bold">{metric.value}</div>
                      <p className="mt-1 text-xs text-neutral-medium">
                        {metric.detail}
                      </p>
                    </CardContent>
                  </Card>
                );
              })}
            </section>
          )}

          {showEmptyState && (
            <section className="grid gap-6 xl:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>Faturação e receitas</CardTitle>
                  <CardDescription>
                    Valores por {data.period.grouping === "day" ? "dia" : "mês"} no
                    período seleccionado.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {data.trend.length === 0 ? (
                    <p className="py-16 text-center text-sm text-neutral-medium">
                      Sem dados para o período seleccionado.
                    </p>
                  ) : (
                    <div className="h-[320px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={data.trend}
                          margin={{ top: 8, right: 12, left: 8, bottom: 8 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" vertical={false} />
                          <XAxis
                            dataKey="label"
                            tickLine={false}
                            axisLine={false}
                            minTickGap={16}
                          />
                          <YAxis
                            tickFormatter={(value: number) =>
                              `${Number(value).toLocaleString("pt-MZ")} MT`
                            }
                            tickLine={false}
                            axisLine={false}
                            width={82}
                          />
                          <Tooltip
                            formatter={(value, name) => [
                              formatMoney(Number(value)),
                              name === "invoiced" ? "Faturado" : "Recebido",
                            ]}
                          />
                          <Legend
                            formatter={(value) =>
                              value === "invoiced" ? "Faturado" : "Recebido"
                            }
                          />
                          <Bar
                            dataKey="invoiced"
                            name="invoiced"
                            fill="#0ea5e9"
                            radius={[4, 4, 0, 0]}
                          />
                          <Bar
                            dataKey="received"
                            name="received"
                            fill="#16a34a"
                            radius={[4, 4, 0, 0]}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Estado das faturas</CardTitle>
                  <CardDescription>
                    Distribuição das faturas emitidas no período seleccionado.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {data.invoiceStatuses.every((item) => item.count === 0) ? (
                    <p className="py-16 text-center text-sm text-neutral-medium">
                      Sem faturas para o período seleccionado.
                    </p>
                  ) : (
                    <div className="h-[320px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={data.invoiceStatuses.filter((item) => item.count > 0)}
                            dataKey="count"
                            nameKey="status"
                            cx="50%"
                            cy="48%"
                            outerRadius={105}
                            label={({ status, percent }) =>
                              `${status} ${(percent * 100).toFixed(0)}%`
                            }
                          >
                            {data.invoiceStatuses
                              .filter((item) => item.count > 0)
                              .map((item, index) => (
                                <Cell
                                  key={item.status}
                                  fill={PIE_COLORS[index % PIE_COLORS.length]}
                                />
                              ))}
                          </Pie>
                          <Tooltip />
                          <Legend />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </CardContent>
              </Card>
            </section>
          )}

          {showEmptyState && (
            <section className="grid gap-6 xl:grid-cols-2">
              <Card>
                <CardHeader>
                  <div className="flex items-start justify-between gap-3">
                    <CardTitle>Avisos de corte</CardTitle>
                    <Link
                      href="/dashboard/reports?type=notices"
                      className="shrink-0 text-sm font-medium text-primary underline-offset-4 hover:underline"
                    >
                      Ver todos
                    </Link>
                  </div>
                  <CardDescription>
                    Até 10 avisos emitidos no período seleccionado.{" "}
                    {kpis
                      ? `${kpis.activeNotices} avisos pendentes ou entregues no total.`
                      : ""}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {data.notices.length === 0 ? (
                    <p className="py-8 text-center text-sm text-neutral-medium">
                      Não há avisos neste período.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {data.notices.map((notice) => (
                        <div
                          key={notice.id}
                          className="flex flex-col gap-2 rounded-md border p-3 sm:flex-row sm:items-start sm:justify-between"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="font-medium">{notice.client.name}</p>
                              <Badge variant="outline">
                                {notice.source === "MANUAL"
                                  ? "Manual"
                                  : notice.source === "EXCEL_IMPORT"
                                    ? "Excel"
                                    : "Automático"}
                              </Badge>
                              {notice.debtAmount > 0 && (
                                <span className="text-xs text-neutral-medium">
                                  Dívida: {formatMoney(notice.debtAmount)}
                                </span>
                              )}
                            </div>
                            <p className="mt-1 whitespace-pre-wrap text-sm text-neutral-medium">
                              {notice.message || "Aviso automático de corte"}
                            </p>
                            {notice.cancellationNote && (
                              <p className="mt-1 text-xs text-rose-700">
                                Nota de cancelamento: {notice.cancellationNote}
                              </p>
                            )}
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <Badge variant={statusBadgeVariant(notice.status)}>
                              {noticeStatusLabel(notice.status)}
                            </Badge>
                            <span className="text-xs text-neutral-medium">
                              {formatDate(notice.createdAt)}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <div className="flex items-start justify-between gap-3">
                    <CardTitle>Ordens de corte</CardTitle>
                    <Link
                      href="/dashboard/reports?type=cutOrders"
                      className="shrink-0 text-sm font-medium text-primary underline-offset-4 hover:underline"
                    >
                      Ver todas
                    </Link>
                  </div>
                  <CardDescription>
                    Até 10 ordens emitidas no período seleccionado.{" "}
                    {kpis
                      ? `${kpis.pendingOrders} pendentes, ${kpis.completedOrders} concluídas e ${kpis.canceledOrders} canceladas no total.`
                      : ""}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {data.cutOrders.length === 0 ? (
                    <p className="py-8 text-center text-sm text-neutral-medium">
                      Não há ordens neste período.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {data.cutOrders.map((order) => (
                        <div
                          key={order.id}
                          className="flex flex-col gap-2 rounded-md border p-3 sm:flex-row sm:items-start sm:justify-between"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="font-medium">
                                {order.client.name} · Contador {order.meter.meterNumber}
                              </p>
                              <Badge variant="outline">
                                {order.source === "AUTOMATIC"
                                  ? "Automática"
                                  : order.source === "MANUAL"
                                    ? "Manual"
                                    : "Excel"}
                              </Badge>
                            </div>
                            <p className="mt-1 whitespace-pre-wrap text-sm text-neutral-medium">
                              {order.message}
                            </p>
                            {order.cancellationNote && (
                              <p className="mt-1 text-xs text-rose-700">
                                Nota de cancelamento: {order.cancellationNote}
                              </p>
                            )}
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <Badge variant={statusBadgeVariant(order.status)}>
                              {orderStatusLabel(order.status)}
                            </Badge>
                            <span className="text-xs text-neutral-medium">
                              {formatDate(order.createdAt)}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </section>
          )}

          {showEmptyState && data.notices.length === 0 && data.cutOrders.length === 0 && (
            <p className="text-xs text-neutral-medium">
              Os indicadores de avisos e ordens mostram o estado actual; as listas
              acima respeitam o intervalo seleccionado.
            </p>
          )}
        </>
      )}
    </div>
  );
}
