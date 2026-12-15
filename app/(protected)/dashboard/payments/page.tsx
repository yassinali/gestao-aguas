"use client";

import { useState, useEffect } from "react";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { AlertCircle, Check, ChevronsUpDown, Plus, Search } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useSessionData } from "@/lib/hooks/useSessionData";
import { toast } from "sonner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { InvoicePDFButton } from "@/components/invoice-pdf-button";

interface Invoice {
  id: string;
  invoiceNumber: string;
  clientName: string;
  totalAmount: number;
  lateFeeAmount: number;
  amountPaid: number;
  remainingAmount: number;
  status: string;
}

interface Payment {
  id: string;
  receiptNumber: string;
  invoice: {
    id: string;
    invoiceNumber: string;
  };
  amount: number;
  paymentMethod: string;
  paymentDate: string;
  client: {
    name: string;
  };
}

const PAYMENT_METHODS = [
  { value: "CASH", label: "Dinheiro" },
  { value: "CARD", label: "Cartão" },
  { value: "BANK_TRANSFER", label: "Transferência Bancária" },
  { value: "EMOLA", label: "E-Mola" },
  { value: "MPESA", label: "M-Pesa" },
] as const;

export default function PaymentsPage() {
  const { data: session } = useSessionData();
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [paymentSearch, setPaymentSearch] = useState("");
  const [enabledPaymentMethods, setEnabledPaymentMethods] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRecording, setIsRecording] = useState(false);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isInvoicePickerOpen, setIsInvoicePickerOpen] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState<string>("");
  const [selectedInvoiceData, setSelectedInvoiceData] =
    useState<Invoice | null>(null);
  const [formData, setFormData] = useState({
    amount: 0, // agora é número
    paymentMethod: "CASH",
    paymentReference: "",
    notes: "",
  });

  useEffect(() => {
    if (session?.user.role !== "CASHIER" && session?.user.role !== "ADMIN")
      return;

    const fetchData = async () => {
      try {
        const [invoicesRes, paymentsRes] = await Promise.all([
          fetch("/api/cashier/pending-invoices"),
          fetch("/api/cashier/payments"),
        ]);
        const [invoicesData, paymentsData] = await Promise.all([
          invoicesRes.json(),
          paymentsRes.json(),
        ]);
        if (!invoicesRes.ok) {
          throw new Error(invoicesData.error || "Falha ao carregar facturas.");
        }
        if (!paymentsRes.ok) {
          throw new Error(paymentsData.error || "Falha ao carregar pagamentos.");
        }
        const availableMethods = PAYMENT_METHODS.filter((method) =>
          invoicesData.paymentMethods?.includes(method.value),
        ).map((method) => method.value);
        setInvoices(Array.isArray(invoicesData.invoices) ? invoicesData.invoices : []);
        setEnabledPaymentMethods(availableMethods);
        setFormData((current) => ({
          ...current,
          paymentMethod: availableMethods.some(
            (method) => method === current.paymentMethod,
          )
            ? current.paymentMethod
            : availableMethods[0] ?? "",
        }));
        setPayments(paymentsData.payments || []);
      } catch (error) {
        console.error("Error fetching data:", error);
        toast.error(
          error instanceof Error ? error.message : "Falha ao carregar dados",
        );
      } finally {
        setIsLoading(false);
      }
    };

    fetchData();
  }, [session]);

  const handleInvoiceSelect = (invoiceId: string) => {
    setSelectedInvoice(invoiceId);
    setIsInvoicePickerOpen(false);
    const invoice = invoices.find((i) => i.id === invoiceId) || null;
    setSelectedInvoiceData(invoice);
    setFormData((current) => ({
      ...current,
      amount: invoice ? invoice.remainingAmount : 0,
    }));
  };

  const handleRecordPayment = async () => {
    if (!selectedInvoice || formData.amount <= 0) {
      toast("Selecione uma fatura e introduza o valor");
      return;
    }
    if (!enabledPaymentMethods.includes(formData.paymentMethod)) {
      toast.error("Seleccione um método de pagamento activo nas configurações.");
      return;
    }

    const amount = Number(formData.amount);
    if (selectedInvoiceData && amount > selectedInvoiceData.remainingAmount) {
      toast(
        `O valor excede o saldo em aberto de ${selectedInvoiceData.remainingAmount} MT`
      );
      return;
    }

    setIsRecording(true);
    try {
      const response = await fetch("/api/cashier/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invoiceId: selectedInvoice,
          amount,
          paymentMethod: formData.paymentMethod,
          paymentReference: formData.paymentReference,
          notes: formData.notes,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Falha ao registar pagamento.");
      }

      setFormData({
        amount: 0,
        paymentMethod: enabledPaymentMethods[0] ?? "",
        paymentReference: "",
        notes: "",
      });
      setSelectedInvoice("");
      setSelectedInvoiceData(null);
      setIsDialogOpen(false);

      // Atualizar dados
      const [invoicesRes, paymentsRes] = await Promise.all([
        fetch("/api/cashier/pending-invoices"),
        fetch("/api/cashier/payments"),
      ]);

      if (invoicesRes.ok)
        setInvoices((await invoicesRes.json()).invoices || []);
      if (paymentsRes.ok)
        setPayments((await paymentsRes.json()).payments || []);

      toast(`Pagamento registado! Recibo: ${data.payment.receiptNumber}`);
    } catch (error) {
      console.error("Error recording payment:", error);
      toast(
        error instanceof Error ? error.message : "Falha ao registar pagamento",
      );
    } finally {
      setIsRecording(false);
    }
  };

  const totalCollected = payments.reduce((sum, p) => sum + Number(p.amount), 0);
  const paymentsToday = payments.filter((p) => {
    const paymentDate = new Date(p.paymentDate);
    const today = new Date();
    return paymentDate.toDateString() === today.toDateString();
  }).length;
  const filteredPayments = payments.filter((payment) => {
    const query = paymentSearch.trim().toLocaleLowerCase();
    return (
      !query ||
      payment.client.name.toLocaleLowerCase().includes(query) ||
      payment.invoice.invoiceNumber.toLocaleLowerCase().includes(query)
    );
  });

  return (
    <div className="p-8 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-neutral-dark">Pagamentos</h1>
          <p className="mt-2">Registar e acompanhar pagamentos de faturas</p>
        </div>

        {/* Dialogo de registo */}
        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogTrigger asChild>
            <Tooltip>
              <TooltipTrigger asChild>
                <span
                  tabIndex={0}
                  className={invoices.length === 0 || enabledPaymentMethods.length === 0 ? "cursor-not-allowed" : "cursor-pointer"}
                >
                  <DialogTrigger asChild>
                    <Button
                      className={`gap-2 ${invoices.length === 0 || enabledPaymentMethods.length === 0 ? "cursor-not-allowed" : "cursor-pointer"}`}
                      disabled={isLoading || invoices.length === 0 || enabledPaymentMethods.length === 0}
                    >
                      <Plus className="w-4 h-4" />
                      Registar Pagamento
                    </Button>
                  </DialogTrigger>
                </span>
              </TooltipTrigger>
              <TooltipContent>
                {invoices.length === 0
                  ? "Não existem facturas pendentes para pagar."
                  : enabledPaymentMethods.length === 0
                    ? "Active pelo menos um método de pagamento nas configurações."
                    : "Registar pagamento"}
              </TooltipContent>
            </Tooltip>
          </DialogTrigger>

          <DialogContent
            className="max-w-md"
            onCloseAutoFocus={() => setIsInvoicePickerOpen(false)}
          >
            <DialogHeader>
              <DialogTitle>Registar Pagamento</DialogTitle>
              <DialogDescription>
                Registe um novo pagamento para uma fatura
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              {/* Selecionar fatura */}
              <div>
                <Label htmlFor="invoice">Selecionar Fatura</Label>
                <Popover
                  open={isInvoicePickerOpen}
                  onOpenChange={setIsInvoicePickerOpen}
                >
                  <PopoverTrigger asChild>
                    <Button
                      id="invoice"
                      type="button"
                      variant="outline"
                      role="combobox"
                      aria-expanded={isInvoicePickerOpen}
                      className="w-full justify-between font-normal"
                    >
                      <span className="truncate">
                        {selectedInvoiceData
                          ? `${selectedInvoiceData.invoiceNumber} - ${selectedInvoiceData.clientName}`
                          : "Escolha uma factura..."}
                      </span>
                      <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent
                    align="start"
                    className="w-[var(--radix-popover-trigger-width)] p-0"
                  >
                    <Command>
                      <CommandInput placeholder="Pesquisar factura ou cliente..." />
                      <CommandList>
                        <CommandEmpty>Nenhuma factura encontrada.</CommandEmpty>
                        <CommandGroup>
                          {invoices.map((invoice) => (
                            <CommandItem
                              key={invoice.id}
                              value={`${invoice.invoiceNumber} ${invoice.clientName}`}
                              onSelect={() => handleInvoiceSelect(invoice.id)}
                            >
                              <Check
                                className={cn(
                                  "mr-2 h-4 w-4",
                                  selectedInvoice === invoice.id
                                    ? "opacity-100"
                                    : "opacity-0",
                                )}
                              />
                              <span className="flex-1 truncate">
                                {invoice.invoiceNumber} - {invoice.clientName}
                              </span>
                              <span className="ml-2 shrink-0 text-xs text-neutral-medium">
                                {invoice.remainingAmount.toLocaleString("pt-MZ", {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                })}{" "}
                                MT
                              </span>
                            </CommandItem>
                          ))}
                        </CommandGroup>
                      </CommandList>
                    </Command>
                  </PopoverContent>
                </Popover>
              </div>

              {/* Saldo da fatura */}
              {selectedInvoiceData && (
                <div className="bg-neutral-light p-3 rounded-lg">
                  <div className="flex justify-between text-sm">
                    <span>Total da fatura</span>
                    <span>
                      {selectedInvoiceData.totalAmount.toLocaleString("pt-MZ", {
                        minimumFractionDigits: 2,
                      })}{" "}
                      MT
                    </span>
                  </div>
                  <div className="mt-1 flex justify-between text-sm">
                    <span>Já pago</span>
                    <span>
                      {selectedInvoiceData.amountPaid.toLocaleString("pt-MZ", {
                        minimumFractionDigits: 2,
                      })}{" "}
                      MT
                    </span>
                  </div>
                  <div className="mt-1 flex justify-between font-semibold text-neutral-dark">
                    <span>Saldo em aberto</span>
                    <span>
                      {selectedInvoiceData.remainingAmount.toLocaleString("pt-MZ", {
                        minimumFractionDigits: 2,
                      })}{" "}
                      MT
                    </span>
                  </div>
                </div>
              )}
              {selectedInvoiceData && selectedInvoiceData.amountPaid > 0 && (
                <Alert>
                  <AlertDescription>
                    Esta factura já tem pagamentos registados. Não será aplicada
                    multa enquanto houver pagamentos associados.
                  </AlertDescription>
                </Alert>
              )}
              {selectedInvoiceData && selectedInvoiceData.lateFeeAmount > 0 && (
                <Alert>
                  <AlertDescription>
                    A multa pendente de{" "}
                    {selectedInvoiceData.lateFeeAmount.toLocaleString("pt-MZ", {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}{" "}
                    MT será removida ao registar este pagamento.
                  </AlertDescription>
                </Alert>
              )}

              {/* Valor a pagar */}
              <div>
                <Label htmlFor="amount">Valor a pagar (MT)</Label>
                <Input
                  id="amount"
                  type="number"
                  min="0.01"
                  max={selectedInvoiceData?.remainingAmount}
                  step="0.01"
                  value={formData.amount}
                  onChange={(e) =>
                    setFormData({ ...formData, amount: Number(e.target.value) })
                  }
                  placeholder="0,00"
                  disabled={!selectedInvoice}
                />
                <p className="mt-1 text-xs text-neutral-medium">
                  Pode registar um pagamento parcial. A factura só será marcada
                  como paga quando o saldo chegar a zero.
                </p>
                {selectedInvoiceData &&
                  formData.amount > 0 &&
                  formData.amount < selectedInvoiceData.remainingAmount && (
                    <p className="mt-1 text-sm font-medium text-amber-700">
                      Pagamento parcial: ficará um saldo de{" "}
                      {(selectedInvoiceData.remainingAmount - formData.amount).toLocaleString(
                        "pt-MZ",
                        { minimumFractionDigits: 2, maximumFractionDigits: 2 },
                      )}{" "}
                      MT. O registo ficará no histórico do cliente e não será
                      aplicada multa.
                    </p>
                  )}
              </div>

              {/* Método de pagamento */}
              <div>
                <Label htmlFor="method">Método de Pagamento</Label>
                {enabledPaymentMethods.length > 0 ? (
                  <Select
                    value={formData.paymentMethod}
                    onValueChange={(value) =>
                      setFormData({ ...formData, paymentMethod: value })
                    }
                  >
                    <SelectTrigger
                      id="method"
                      disabled={!selectedInvoice}
                    >
                      <SelectValue placeholder="Seleccione o método" />
                    </SelectTrigger>
                    <SelectContent>
                      {PAYMENT_METHODS.filter((method) =>
                        enabledPaymentMethods.includes(method.value),
                      ).map((method) => (
                        <SelectItem key={method.value} value={method.value}>
                          {method.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <Alert>
                    <AlertDescription>
                      Nenhum método de pagamento está activo nas configurações.
                    </AlertDescription>
                  </Alert>
                )}
              </div>

              {/* Referência e notas */}
              <div>
                <Label htmlFor="reference">Referência do Pagamento</Label>
                <Input
                  id="reference"
                  value={formData.paymentReference}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      paymentReference: e.target.value,
                    })
                  }
                  placeholder="ID da transação ou referência"
                  disabled={!selectedInvoice}
                />
              </div>
              <div>
                <Label htmlFor="notes">Notas (Opcional)</Label>
                <Textarea
                  id="notes"
                  value={formData.notes}
                  onChange={(e) =>
                    setFormData({ ...formData, notes: e.target.value })
                  }
                  placeholder="Notas adicionais..."
                  disabled={!selectedInvoice}
                  className="text-sm"
                />
              </div>

              <Button
                onClick={handleRecordPayment}
                className="w-full cursor-pointer"
                disabled={
                  !selectedInvoice ||
                  formData.amount <= 0 ||
                  !enabledPaymentMethods.includes(formData.paymentMethod) ||
                  isRecording
                }
              >
                {isRecording ? "A registar..." : "Registar Pagamento"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {/* Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">
              Total Arrecadado
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold">
              {totalCollected.toLocaleString("pt-PT", {
                minimumFractionDigits: 2,
              })}{" "}
              MT
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">
              Pagamentos Pendentes
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold">{invoices.length}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">
              Pagamentos Hoje
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-primary">
              {paymentsToday}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Tabela de pagamentos */}
      <Card>
        <CardHeader>
          <CardTitle>Pagamentos Recentes</CardTitle>
          <CardDescription>Últimos pagamentos registados</CardDescription>
          <div className="relative mt-3 max-w-md">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-medium" />
            <Input
              value={paymentSearch}
              onChange={(event) => setPaymentSearch(event.target.value)}
              placeholder="Pesquisar por cliente ou nº de factura..."
              className="pl-9"
            />
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="text-center py-8">A carregar pagamentos...</div>
          ) : payments.length === 0 ? (
            <Alert>
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>
                Nenhum pagamento registado ainda
              </AlertDescription>
            </Alert>
          ) : filteredPayments.length === 0 ? (
            <div className="py-8 text-center text-neutral-medium">
              Nenhum pagamento corresponde à pesquisa.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Recibo #</TableHead>
                    <TableHead>Fatura</TableHead>
                    <TableHead>Cliente</TableHead>
                    <TableHead>Valor (MT)</TableHead>
                    <TableHead>Método</TableHead>
                    <TableHead>Data</TableHead>
                    <TableHead className="text-right">Recibo</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredPayments.map((payment) => (
                    <TableRow key={payment.id}>
                      <TableCell className="font-medium">
                        {payment.receiptNumber}
                      </TableCell>
                      <TableCell>{payment.invoice.invoiceNumber}</TableCell>
                      <TableCell>{payment.client.name}</TableCell>
                      <TableCell className="font-semibold">
                        {Number(payment.amount).toLocaleString("pt-PT", {
                          minimumFractionDigits: 2,
                        })}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">
                          {
                            PAYMENT_METHODS.find(
                              (m) => m.value === payment.paymentMethod
                            )?.label
                          }
                        </Badge>
                      </TableCell>
                      <TableCell className="text-sm">
                        {new Date(payment.paymentDate).toLocaleDateString()}
                      </TableCell>
                      <TableCell className="text-right">
                        <InvoicePDFButton
                          invoiceId={payment.invoice.id}
                          invoiceNumber={payment.invoice.invoiceNumber}
                          hasPayments
                          isPaid
                          showInvoiceAction={false}
                          paymentId={payment.id}
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
