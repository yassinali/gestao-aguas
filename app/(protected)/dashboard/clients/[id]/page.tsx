"use client";

import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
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
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ArrowLeft, FileText, Plus } from "lucide-react";
import { toast } from "sonner";
import Link from "next/link";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface ClientReading {
  id: string;
  readingDate: string;
  previousReading: number | string;
  reading: number | string;
  consumption: number | string;
  isInitialReading: boolean;
  notes: string | null;
  recordedBy: { name: string };
}

interface Meter {
  id: string;
  meterNumber: string;
  serialNumber: string;
  status: string;
  installationDate: string;
  lastReading: string;
  lastReadingDate?: string | null;
  isCurrentMeter: boolean;
  replacedAt?: string | null;
  replacedById?: string | null;
  replacedByUserId?: string | null;
  replacementReason?: string | null;
  readings: ClientReading[];
}

interface ClientInvoice {
  id: string;
  invoiceNumber: string;
  previousReading: number | string;
  currentReading: number | string;
  consumption: number | string;
  baseCharge: number | string;
  unitPrice: number | string;
  totalAmount: number | string;
  lateFeeAmount: number | string;
  isEstimated: boolean;
  estimatedForPeriod: string | null;
  issuanceDate: string;
  dueDate: string;
  status: string;
  notes: string | null;
  meter: { meterNumber: string } | null;
  issuedBy: { name: string };
  billedConsumption: number | string;
  estimatedConsumptionApplied: number | string;
  consumptionCreditApplied: number | string;
  consumptionCreditRemaining: number | string;
  reconciledEstimates: {
    estimatedConsumption: number | string;
    estimatedInvoice: {
      invoiceNumber: string;
      estimatedForPeriod: string | null;
    };
  }[];
  payments: { amount: number | string }[];
}

interface ClientPayment {
  id: string;
  invoiceId: string;
  amount: number | string;
  paymentMethod: string;
  paymentReference: string | null;
  receiptNumber: string;
  paymentDate: string;
  notes: string | null;
  recordedBy: { name: string };
  invoice: {
    invoiceNumber: string;
    totalAmount: number | string;
    lateFeeAmount: number | string;
    status: string;
  };
}

interface ClientCutNotice {
  id: string;
  cycleKey: string;
  debtAmount: number | string;
  overdueInvoiceCount: number;
  overdueDays: number;
  status: string;
  deliveredAt: string | null;
  resolvedAt: string | null;
  cancellationNote: string | null;
  canceledAt: string | null;
  createdAt: string;
}

interface Client {
  id: string;
  name: string;
  email: string | null;
  phone: string;
  address: string;
  isActive: boolean;
  connectionDate: string;
  createdBy: { name: string; email: string };
  contracts: {
    id: string;
    contractNumber: number;
    isActive: boolean;
    startDate: string;
    endDate: string | null;
    meters: Meter[];
  }[];
  invoices: ClientInvoice[];
  payments: ClientPayment[];
  cutNotices: ClientCutNotice[];
}

const formatMoney = (value: number | string) =>
  `${Number(value).toLocaleString("pt-MZ", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} MT`;

const invoiceLateFee = (invoice: ClientInvoice) =>
  invoice.payments.length > 0 && invoice.status !== "PAID"
    ? 0
    : Number(invoice.lateFeeAmount);

const formatDate = (value: string | null) =>
  value
    ? new Date(value).toLocaleDateString("pt-PT", {
        timeZone: "Africa/Maputo",
      })
    : "-";

const invoiceStatusLabels: Record<string, string> = {
  PENDING: "Pendente",
  PAID: "Paga",
  OVERDUE: "Atrasada",
  CANCELED: "Cancelada",
};

const paymentMethodLabels: Record<string, string> = {
  CASH: "Dinheiro",
  CARD: "Cartão",
  BANK_TRANSFER: "Transferência bancária",
  EMOLA: "e-Mola",
  MPESA: "M-Pesa",
};

const cutNoticeStatusLabels: Record<string, string> = {
  PENDING: "Pendente",
  DELIVERED: "Entregue",
  RESOLVED: "Resolvido",
  CANCELED: "Cancelado",
};

export default function ClientDetailsPage() {
  const { data: session } = useSessionData();
  const router = useRouter();
  const params = useParams();
  const clientId = params.id as string;

  const [client, setClient] = useState<Client | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isAddMeterDialogOpen, setIsAddMeterDialogOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [meterFormData, setMeterFormData] = useState({
    meterNumber: "",
    serialNumber: "",
    replacedMeterId: "",
    replacementReason: "",
  });

  useEffect(() => {
    if (session?.user.role !== "ADMIN") return;
    fetchClientDetails();
  }, [session, clientId]);

  const fetchClientDetails = async () => {
    try {
      const response = await fetch(`/api/admin/clients/${clientId}`);
      if (!response.ok) throw new Error("Não foi possível carregar o cliente.");
      const data = await response.json();
      setClient(data.client);
    } catch (error) {
      console.error("Failed to fetch client details:", error);
      toast("Erro ao carregar dados do cliente");
    } finally {
      setIsLoading(false);
    }
  };

  const handleAddMeter = async () => {
    if (!meterFormData.meterNumber || !meterFormData.serialNumber) {
      toast("Por favor preencha todos os campos");
      return;
    }

    setIsSubmitting(true);
    try {
      const body: any = {
        clientId,
        meterNumber: meterFormData.meterNumber,
        serialNumber: meterFormData.serialNumber,
      };

      if (meterFormData.replacedMeterId) {
        body.replacedMeterId = meterFormData.replacedMeterId;
        body.replacementReason =
          meterFormData.replacementReason || "Routine replacement";
      }

      const response = await fetch("/api/admin/meters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (response.ok) {
        await fetchClientDetails();
        setMeterFormData({
          meterNumber: "",
          serialNumber: "",
          replacedMeterId: "",
          replacementReason: "",
        });
        setIsAddMeterDialogOpen(false);
        toast("Contador adicionado com sucesso");
      } else {
        const error = await response.json();
        toast(`Erro: ${error.error}`);
      }
    } catch (error) {
      console.error("Failed to add meter:", error);
      toast("Erro ao adicionar contador");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="p-8 text-center">Carregando dados do cliente...</div>
    );
  }

  if (!client) {
    return <div className="p-8 text-center">Cliente não encontrado</div>;
  }

  const meters =
    client.contracts?.flatMap((contract) =>
      contract.meters.map((meter) => ({
        ...meter,
        contractNumber: contract.contractNumber,
      })),
    ) || [];
  const currentMeter = meters.find((meter) => meter.isCurrentMeter) || null;
  const replacedMeters = meters.filter((meter) => !meter.isCurrentMeter);
  const activeMeters = meters.filter((meter) => meter.isCurrentMeter);
  const readings = meters
    .flatMap((meter) =>
      meter.readings.map((reading) => ({
        ...reading,
        meterNumber: meter.meterNumber,
        contractNumber: meter.contractNumber,
      })),
    )
    .sort(
      (first, second) =>
        new Date(second.readingDate).getTime() -
        new Date(first.readingDate).getTime(),
    );
  const invoices = client.invoices ?? [];
  const payments = client.payments ?? [];
  const billableInvoices = invoices.filter(
    (invoice) => invoice.status !== "CANCELED",
  );
  const totalPaid = payments.reduce(
    (sum, payment) => sum + Number(payment.amount),
    0,
  );
  const outstandingBalance = billableInvoices.reduce((sum, invoice) => {
    const paid = invoice.payments.reduce(
      (invoicePaid, payment) => invoicePaid + Number(payment.amount),
      0,
    );
    return (
      sum +
      Math.max(
        0,
        Number(invoice.totalAmount) + invoiceLateFee(invoice) - paid,
      )
    );
  }, 0);

  return (
    <div className="p-8 space-y-6">
      {" "}
      <div className="flex items-center gap-4">
        <Button
          variant="outline"
          size="sm"
          onClick={() => router.back()}
          className="gap-2"
        >
          {" "}
          <ArrowLeft className="w-4 h-4" />
          Voltar{" "}
        </Button>{" "}
        <h1 className="text-3xl font-bold text-neutral-dark">
          {client.name}{" "}
        </h1>{" "}
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Facturas emitidas</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold">
            {billableInvoices.length}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Leituras registadas</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold">
            {readings.length}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Total pago</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold text-green-700">
            {formatMoney(totalPaid)}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Saldo em dívida</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold text-red-700">
            {formatMoney(outstandingBalance)}
          </CardContent>
        </Card>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card className="md:col-span-2">
          <CardHeader>
            <CardTitle>Informações do Cliente</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label className="text-sm font-semibold text-neutral-medium">
                  Email
                </Label>
                <p className="text-neutral-dark">{client.email || "Não informado"}</p>
              </div>
              <div>
                <Label className="text-sm font-semibold text-neutral-medium">
                  Telefone
                </Label>
                <p className="text-neutral-dark">{client.phone || "Não informado"}</p>
              </div>
            </div>
            <div>
              <Label className="text-sm font-semibold text-neutral-medium">
                Morada
              </Label>
              <p className="text-neutral-dark">{client.address || "Não informado"}</p>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label className="text-sm font-semibold text-neutral-medium">
                  Estado
                </Label>
                <Badge
                  className={
                    client.isActive
                      ? "bg-green-100 text-green-800"
                      : "bg-red-100 text-red-800"
                  }
                >
                  {client.isActive ? "Activo" : "Inactivo"}
                </Badge>
              </div>
              <div>
                <Label className="text-sm font-semibold text-neutral-medium">
                  Data de Registo
                </Label>
                <p className="text-neutral-dark">
                  {formatDate(client.connectionDate)}
                </p>
              </div>
              <div>
                <Label className="text-sm font-semibold text-neutral-medium">
                  Registado por
                </Label>
                <p className="text-neutral-dark">
                  {client.createdBy.name} ({client.createdBy.email})
                </p>
              </div>
              <div>
                <Label className="text-sm font-semibold text-neutral-medium">
                  Contratos
                </Label>
                <p className="text-neutral-dark">
                  {client.contracts.length}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {currentMeter && (
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Contador Actual</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label className="text-xs ">Número</Label>
                  <p className="font-semibold">{currentMeter.meterNumber}</p>
                </div>
                <div>
                  <Label className="text-xs ">Série</Label>
                  <p className="font-semibold">{currentMeter.serialNumber}</p>
                </div>
                <div>
                  <Label className="text-xs ">Estado</Label>
                  <Badge className="bg-green-100 text-green-800">Activo</Badge>
                </div>
                <div>
                  <Label className="text-xs ">Última Leitura</Label>
                  <p className="font-semibold">{currentMeter.lastReading} m³</p>
                </div>
                <div>
                  <Button
                    variant="outline"
                    size="sm"
                    className="flex items-center gap-2"
                    asChild
                  >
                    <Link
                      href={`/dashboard/clients/${client.id}/invoices`}
                      className="flex items-center gap-2"
                    >
                      <FileText className="w-4 h-4" />
                      Ver Histórico
                    </Link>
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
      <Tabs defaultValue="all" className="w-full">
        <TabsList>
          <TabsTrigger value="all" className="cursor-pointer">
            Todos os Contadores ({meters.length})
          </TabsTrigger>
          <TabsTrigger value="current" className="cursor-pointer">
            Actual
          </TabsTrigger>
          <TabsTrigger value="replaced" className="cursor-pointer">
            Histórico ({replacedMeters.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="all" className="space-y-4">
          <div className="flex justify-end">
            <Dialog
              open={isAddMeterDialogOpen}
              onOpenChange={setIsAddMeterDialogOpen}
            >
              <DialogTrigger asChild>
                <Button className="gap-2 cursor-pointer">
                  <Plus className="w-4 h-4" />
                  Adicionar Contador
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Adicionar Novo Contador</DialogTitle>
                  <DialogDescription>
                    Registar novo contador para este cliente
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-4">
                  <div>
                    <Label htmlFor="meter-number">Número do Contador</Label>
                    <Input
                      id="meter-number"
                      value={meterFormData.meterNumber}
                      onChange={(e) =>
                        setMeterFormData({
                          ...meterFormData,
                          meterNumber: e.target.value,
                        })
                      }
                      placeholder="CTR-002"
                    />
                  </div>
                  <div>
                    <Label htmlFor="serial-number">Número de Série</Label>
                    <Input
                      id="serial-number"
                      value={meterFormData.serialNumber}
                      onChange={(e) =>
                        setMeterFormData({
                          ...meterFormData,
                          serialNumber: e.target.value,
                        })
                      }
                      placeholder="SN-2024-002"
                    />
                  </div>
                  <div>
                    <Label htmlFor="replaced-meter">
                      Substituir Contador (opcional)
                    </Label>
                    <select
                      id="replaced-meter"
                      value={meterFormData.replacedMeterId}
                      onChange={(e) =>
                        setMeterFormData({
                          ...meterFormData,
                          replacedMeterId: e.target.value,
                        })
                      }
                      className="w-full border rounded p-2"
                    >
                      <option value="">Nenhum</option>
                      {activeMeters.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.meterNumber} - {m.serialNumber}
                        </option>
                      ))}
                    </select>
                  </div>
                  <Button
                    onClick={handleAddMeter}
                    className="w-full cursor-pointer"
                    disabled={isSubmitting}
                  >
                    {isSubmitting ? "A adicionar..." : "Adicionar Contador"}
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
          </div>
          <div className="space-y-2">
            {meters.length > 0 ? (
              meters.map((meter) => (
                <Card key={meter.id}>
                  <CardContent className="pt-6">
                    <div className="flex items-start justify-between">
                      <div className="space-y-2">
                        <div>
                          <p className="font-semibold">
                            Nº {meter.meterNumber}
                          </p>
                          <p className="text-sm ">
                            Série: {meter.serialNumber}
                          </p>
                          <p className="text-sm">
                            Contrato: {meter.contractNumber}
                          </p>
                        </div>
                        <p className="text-xs ">
                          Instalado em:{" "}
                          {new Date(meter.installationDate).toLocaleDateString(
                            "pt-PT"
                          )}
                        </p>
                      </div>
                      <div className="text-right">
                        {meter.isCurrentMeter ? (
                          <Badge className="bg-green-100 text-green-800">
                            Actual
                          </Badge>
                        ) : (
                          <div className="space-y-1">
                            <Badge className="bg-blue-100 text-blue-800 block">
                              Substituído
                            </Badge>
                            {meter.replacedAt && (
                              <p className="text-xs ">
                                {new Date(meter.replacedAt).toLocaleDateString(
                                  "pt-PT"
                                )}
                              </p>
                            )}
                            {meter.replacementReason && (
                              <p className="text-xs ">
                                {meter.replacementReason}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))
            ) : (
              <p className="text-center py-8 ">Nenhum contador registado</p>
            )}
          </div>
        </TabsContent>

        <TabsContent value="current">
          {currentMeter ? (
            <Card>
              <CardContent className="pt-6">
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <Label className="text-sm ">Número</Label>
                      <p className="font-semibold text-lg">
                        {currentMeter.meterNumber}
                      </p>
                    </div>
                    <div>
                      <Label className="text-sm ">Série</Label>
                      <p className="font-semibold text-lg">
                        {currentMeter.serialNumber}
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <Label className="text-sm ">Data de Instalação</Label>
                      <p className="font-semibold">
                        {new Date(
                          currentMeter.installationDate
                        ).toLocaleDateString("pt-PT")}
                      </p>
                    </div>
                    <div>
                      <Label className="text-sm ">Última Leitura</Label>
                      <p className="font-semibold">
                        {currentMeter.lastReading} m³
                      </p>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          ) : (
            <p className="text-center py-8 ">Nenhum contador activo</p>
          )}
        </TabsContent>

        <TabsContent value="replaced" className="space-y-2">
          {replacedMeters.length > 0 ? (
            replacedMeters.map((meter) => (
              <Card key={meter.id}>
                <CardContent className="pt-6">
                  <div className="space-y-3">
                    <div className="flex justify-between items-start">
                      <div>
                        <p className="font-semibold">Nº {meter.meterNumber}</p>
                        <p className="text-sm ">Série: {meter.serialNumber}</p>
                      </div>
                      <Badge className="bg-blue-100 text-blue-800">
                        Substituído
                      </Badge>
                    </div>
                    <div className="grid grid-cols-2 gap-4 text-sm">
                      <div>
                        <Label className="text-xs ">Data de Instalação</Label>
                        <p>
                          {new Date(meter.installationDate).toLocaleDateString(
                            "pt-PT"
                          )}
                        </p>
                      </div>
                      <div>
                        <Label className="text-xs ">Data de Substituição</Label>
                        <p>
                          {meter.replacedAt
                            ? new Date(meter.replacedAt).toLocaleDateString(
                                "pt-PT"
                              )
                            : "-"}
                        </p>
                      </div>
                    </div>
                    {meter.replacementReason && (
                      <div>
                        <Label className="text-xs text-neutral-medium">
                          Motivo
                        </Label>
                        <p className="text-sm">{meter.replacementReason}</p>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))
          ) : (
            <p className="text-center py-8 text-neutral-medium">
              Nenhum contador no histórico
            </p>
          )}
        </TabsContent>
      </Tabs>
      <Card>
        <CardHeader>
          <CardTitle>Contratos</CardTitle>
          <CardDescription>Contratos actuais e anteriores deste cliente</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {client.contracts.length === 0 ? (
            <p className="text-sm text-neutral-medium">Nenhum contrato registado.</p>
          ) : (
            client.contracts.map((contract) => (
              <div
                key={contract.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3"
              >
                <div>
                  <p className="font-medium">Contrato {contract.contractNumber}</p>
                  <p className="text-sm text-neutral-medium">
                    Início: {formatDate(contract.startDate)}
                    {contract.endDate ? ` · Fim: ${formatDate(contract.endDate)}` : ""}
                  </p>
                  <p className="text-sm text-neutral-medium">
                    Contadores: {contract.meters.map((meter) => meter.meterNumber).join(", ") || "Nenhum"}
                  </p>
                </div>
                <Badge className={contract.isActive ? "bg-green-100 text-green-800" : "bg-gray-100 text-gray-800"}>
                  {contract.isActive ? "Activo" : "Inactivo"}
                </Badge>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Histórico de leituras</CardTitle>
          <CardDescription>Leituras registadas em todos os contadores do cliente</CardDescription>
        </CardHeader>
        <CardContent>
          {readings.length === 0 ? (
            <p className="py-4 text-center text-sm text-neutral-medium">Nenhuma leitura registada.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Data</TableHead>
                    <TableHead>Contrato</TableHead>
                    <TableHead>Contador</TableHead>
                    <TableHead>Anterior (m³)</TableHead>
                    <TableHead>Actual (m³)</TableHead>
                    <TableHead>Consumo (m³)</TableHead>
                    <TableHead>Registado por</TableHead>
                    <TableHead>Notas</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {readings.map((reading) => (
                    <TableRow key={reading.id}>
                      <TableCell>{formatDate(reading.readingDate)}</TableCell>
                      <TableCell>{reading.contractNumber}</TableCell>
                      <TableCell>{reading.meterNumber}</TableCell>
                      <TableCell>
                        {Number(reading.previousReading).toLocaleString("pt-MZ")}
                      </TableCell>
                      <TableCell>{Number(reading.reading).toLocaleString("pt-MZ")}</TableCell>
                      <TableCell>
                        {Number(reading.consumption).toLocaleString("pt-MZ")}
                      </TableCell>
                      <TableCell>{reading.recordedBy.name}</TableCell>
                      <TableCell>{reading.notes || "-"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Facturação</CardTitle>
          <CardDescription>Facturas, valores cobrados, pagamentos e saldo por factura</CardDescription>
        </CardHeader>
        <CardContent>
          {invoices.length === 0 ? (
            <p className="py-4 text-center text-sm text-neutral-medium">Nenhuma factura registada.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Factura</TableHead>
                    <TableHead>Contador</TableHead>
                    <TableHead>Leituras (anterior → actual)</TableHead>
                    <TableHead>Consumo</TableHead>
                    <TableHead>Total</TableHead>
                    <TableHead>Pago</TableHead>
                    <TableHead>Em dívida</TableHead>
                    <TableHead>Emissão / vencimento</TableHead>
                    <TableHead>Estado</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {invoices.map((invoice) => {
                    const lateFee = invoiceLateFee(invoice);
                    const total = Number(invoice.totalAmount) + lateFee;
                    const paid = invoice.payments.reduce(
                      (sum, payment) => sum + Number(payment.amount),
                      0,
                    );
                    const balance =
                      invoice.status === "CANCELED" ? 0 : Math.max(0, total - paid);

                    return (
                      <TableRow key={invoice.id}>
                        <TableCell className="font-medium">
                          <div>{invoice.invoiceNumber}</div>
                          {invoice.isEstimated && <Badge variant="outline">Estimativa</Badge>}
                          {invoice.estimatedForPeriod && (
                            <div className="text-xs text-neutral-medium">
                              Período: {formatDate(invoice.estimatedForPeriod)}
                            </div>
                          )}
                          <div className="text-xs text-neutral-medium">
                            Emitida por {invoice.issuedBy.name}
                          </div>
                          {invoice.notes && (
                            <div className="text-xs text-neutral-medium">
                              {invoice.notes}
                            </div>
                          )}
                        </TableCell>
                        <TableCell>{invoice.meter?.meterNumber ?? "-"}</TableCell>
                        <TableCell>
                          {Number(invoice.previousReading).toLocaleString("pt-MZ")} →{" "}
                          {Number(invoice.currentReading).toLocaleString("pt-MZ")}
                        </TableCell>
                        <TableCell>
                          <div>Medido: {Number(invoice.consumption).toLocaleString("pt-MZ")} m³</div>
                          {invoice.reconciledEstimates.length > 0 ||
                          Number(invoice.consumptionCreditApplied) > 0 ||
                          Number(invoice.consumptionCreditRemaining) > 0 ? (
                            <div className="mt-1 space-y-0.5 text-xs text-neutral-medium">
                              <div>
                                Estimativas já facturadas:{" "}
                                {invoice.reconciledEstimates
                                  .reduce(
                                    (sum, estimate) =>
                                      sum + Number(estimate.estimatedConsumption),
                                    0,
                                  )
                                  .toLocaleString("pt-MZ")} m³
                              </div>
                              <div>
                                Descontadas agora:{" "}
                                {Number(invoice.estimatedConsumptionApplied).toLocaleString("pt-MZ")} m³
                                {" · "}Crédito aplicado:{" "}
                                {Number(invoice.consumptionCreditApplied).toLocaleString("pt-MZ")} m³
                              </div>
                              <div>
                                Facturado agora:{" "}
                                {Number(invoice.billedConsumption).toLocaleString("pt-MZ")} m³
                                {" · "}Crédito restante:{" "}
                                {Number(invoice.consumptionCreditRemaining).toLocaleString("pt-MZ")} m³
                              </div>
                              {invoice.reconciledEstimates.map((estimate) => (
                                <div key={estimate.estimatedInvoice.invoiceNumber}>
                                  Factura estimada {estimate.estimatedInvoice.invoiceNumber}
                                  {estimate.estimatedInvoice.estimatedForPeriod
                                    ? ` (${formatDate(estimate.estimatedInvoice.estimatedForPeriod)})`
                                    : ""}
                                  : {Number(estimate.estimatedConsumption).toLocaleString("pt-MZ")} m³
                                </div>
                              ))}
                            </div>
                          ) : null}
                        </TableCell>
                        <TableCell>
                          <div>{formatMoney(total)}</div>
                          <div className="text-xs text-neutral-medium">
                            Base {formatMoney(invoice.baseCharge)} · {formatMoney(invoice.unitPrice)}/m³
                          </div>
                        </TableCell>
                        <TableCell>{formatMoney(paid)}</TableCell>
                        <TableCell>{formatMoney(balance)}</TableCell>
                        <TableCell>
                          {formatDate(invoice.issuanceDate)} / {formatDate(invoice.dueDate)}
                        </TableCell>
                        <TableCell>
                          {invoice.status === "PENDING" &&
                          balance > 0 &&
                          new Date(invoice.dueDate) < new Date()
                            ? "Atrasada"
                            : invoiceStatusLabels[invoice.status] ?? invoice.status}
                          {lateFee > 0
                            ? ` · Multa ${formatMoney(lateFee)}`
                            : ""}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
          <div className="mt-4">
            <Button variant="outline" size="sm" asChild>
              <Link href={`/dashboard/clients/${client.id}/invoices`}>
                <FileText className="mr-2 h-4 w-4" />
                Abrir histórico de facturas
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Pagamentos recebidos</CardTitle>
          <CardDescription>Recibos e detalhes de cada pagamento registado</CardDescription>
        </CardHeader>
        <CardContent>
          {payments.length === 0 ? (
            <p className="py-4 text-center text-sm text-neutral-medium">Nenhum pagamento registado.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Data</TableHead>
                    <TableHead>Recibo</TableHead>
                    <TableHead>Factura</TableHead>
                    <TableHead>Valor</TableHead>
                    <TableHead>Situação da factura</TableHead>
                    <TableHead>Método</TableHead>
                    <TableHead>Referência</TableHead>
                    <TableHead>Recebido por</TableHead>
                    <TableHead>Notas</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {payments.map((payment) => {
                    const invoice = invoices.find(
                      (candidate) => candidate.id === payment.invoiceId,
                    );
                    const invoiceTotal = invoice
                      ? Number(invoice.totalAmount) + invoiceLateFee(invoice)
                      : 0;
                    const invoicePaid = invoice
                      ? invoice.payments.reduce(
                          (sum, invoicePayment) =>
                            sum + Number(invoicePayment.amount),
                          0,
                        )
                      : 0;
                    const invoiceBalance = Math.max(0, invoiceTotal - invoicePaid);

                    return (
                      <TableRow key={payment.id}>
                        <TableCell>{formatDate(payment.paymentDate)}</TableCell>
                        <TableCell className="font-medium">{payment.receiptNumber}</TableCell>
                        <TableCell>{payment.invoice.invoiceNumber}</TableCell>
                        <TableCell>{formatMoney(payment.amount)}</TableCell>
                        <TableCell>
                          {invoice?.status === "CANCELED" ? (
                            <Badge variant="destructive">Cancelada</Badge>
                          ) : invoiceBalance > 0 ? (
                            <Badge variant="outline">
                              Parcial · saldo {formatMoney(invoiceBalance)}
                            </Badge>
                          ) : (
                            <Badge variant="secondary">Liquidada</Badge>
                          )}
                        </TableCell>
                        <TableCell>
                          {paymentMethodLabels[payment.paymentMethod] ??
                            payment.paymentMethod}
                        </TableCell>
                        <TableCell>{payment.paymentReference || "-"}</TableCell>
                        <TableCell>{payment.recordedBy.name}</TableCell>
                        <TableCell>{payment.notes || "-"}</TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {client.cutNotices.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Avisos de corte</CardTitle>
            <CardDescription>Histórico de avisos de dívida associados ao cliente</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Ciclo</TableHead>
                    <TableHead>Data</TableHead>
                    <TableHead>Dívida</TableHead>
                    <TableHead>Facturas em atraso</TableHead>
                    <TableHead>Dias em atraso</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead>Datas / nota de cancelamento</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {client.cutNotices.map((notice) => (
                    <TableRow key={notice.id}>
                      <TableCell>{notice.cycleKey}</TableCell>
                      <TableCell>{formatDate(notice.createdAt)}</TableCell>
                      <TableCell>{formatMoney(notice.debtAmount)}</TableCell>
                      <TableCell>{notice.overdueInvoiceCount}</TableCell>
                      <TableCell>{notice.overdueDays}</TableCell>
                      <TableCell>
                        {cutNoticeStatusLabels[notice.status] ?? notice.status}
                      </TableCell>
                      <TableCell>
                        <div>
                          Entregue: {formatDate(notice.deliveredAt)}
                          <br />
                          Resolvido: {formatDate(notice.resolvedAt)}
                          <br />
                          Cancelado: {formatDate(notice.canceledAt)}
                        </div>
                        {notice.cancellationNote && (
                          <p className="mt-1 whitespace-normal text-xs text-neutral-medium">
                            Nota: {notice.cancellationNote}
                          </p>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
