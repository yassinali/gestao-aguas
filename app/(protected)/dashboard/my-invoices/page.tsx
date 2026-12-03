"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Eye, Download, AlertCircle, CheckCircle, Loader2 } from "lucide-react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { useSessionData } from "@/lib/hooks/useSessionData"
import { toast } from "sonner"
import { isSuperAdminEmail } from "@/lib/super-admin"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"

interface Invoice {
  id: string
  invoiceNumber: string
  currentReading: number
  consumption: number
  billedConsumption: number
  estimatedConsumptionApplied: number
  consumptionCreditApplied: number
  consumptionCreditRemaining: number
  reconciledEstimates: {
    estimatedConsumption: number | string
    estimatedInvoice: {
      invoiceNumber: string
      estimatedForPeriod: string | null
    }
  }[]
  baseCharge: number
  totalAmount: number
  lateFeeAmount: number
  isEstimated: boolean
  status: string
  issuanceDate: string
  dueDate: string
  remainingAmount: number
}

export default function MyInvoicesPage() {
  const { data: session } = useSessionData()
  const isSuperAdmin = isSuperAdminEmail(session?.user?.email)
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null)
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [statusFilter, setStatusFilter] = useState("ALL")
  const [downloadingInvoiceId, setDownloadingInvoiceId] = useState<string | null>(null)

  useEffect(() => {
    const fetchInvoices = async () => {
      try {
        if (!session?.user) return

        const response = await fetch("/api/client/invoices")
        if (response.ok) {
          const data = await response.json()
          setInvoices(data.invoices)
        }
      } catch (error) {
        console.error("Error fetching invoices:", error)
        toast("Falha ao carregar as faturas")
      } finally {
        setIsLoading(false)
      }
    }

    fetchInvoices()
  }, [session, toast])

  const getStatusColor = (status: string) => {
    switch (status) {
      case "PAID":
        return "bg-green-100 text-green-800"
      case "PENDING":
        return "bg-yellow-100 text-yellow-800"
      case "OVERDUE":
        return "bg-red-100 text-red-800"
      default:
        return "bg-gray-100 text-gray-800"
    }
  }

  const filteredInvoices = statusFilter === "ALL" ? invoices : invoices.filter((i) => i.status === statusFilter)

  const stats = {
    total: invoices.length,
    pending: invoices.filter((i) => i.status === "PENDING").length,
    paid: invoices.filter((i) => i.status === "PAID").length,
    overdue: invoices.filter((i) => i.status === "OVERDUE").length,
    totalPending: invoices
      .filter((i) => i.status === "PENDING" || i.status === "OVERDUE")
      .reduce((sum, i) => sum + Number(i.totalAmount), 0),
    averageConsumption:
      invoices.length > 0
        ? (invoices.reduce((sum, i) => sum + Number(i.consumption), 0) / invoices.length).toFixed(2)
        : "0",
  }

  const openInvoiceDetails = (invoice: Invoice) => {
    setSelectedInvoice(invoice)
    setIsDialogOpen(true)
  }

  const handleDownloadInvoice = async (invoice: Invoice) => {
    if (invoice.status === "PAID" || Number(invoice.remainingAmount) <= 0) {
      return
    }

    const printWindow = window.open("", "_blank")
    if (!printWindow) {
      toast.error("Permita janelas pop-up para abrir a factura.")
      return
    }

    setDownloadingInvoiceId(invoice.id)
    try {
      const response = await fetch(
        `/api/admin/invoices/pdf?invoiceId=${encodeURIComponent(invoice.id)}`,
      )
      if (!response.ok) {
        const result = await response.json().catch(() => null)
        throw new Error(result?.error || "Erro ao gerar factura")
      }

      printWindow.document.write(await response.text())
      printWindow.document.close()
      printWindow.focus()
      printWindow.print()
    } catch (error) {
      console.error("Erro ao gerar factura:", error)
      printWindow.close()
      toast.error(error instanceof Error ? error.message : "Erro ao gerar factura")
    } finally {
      setDownloadingInvoiceId(null)
    }
  }

  const getInvoiceCalculations = (invoice: Invoice) => {
    const consumption = Number(invoice.billedConsumption) || 0
    const totalAmount = Number(invoice.totalAmount) || 0
    const lateFeeAmount = Number(invoice.lateFeeAmount) || 0
    const baseCharge = Number(invoice.baseCharge) || 0
    const consumptionCost =
      consumption > 0
        ? totalAmount - lateFeeAmount - baseCharge
        : totalAmount - lateFeeAmount
    const unitPrice = consumption > 0 ? consumptionCost / consumption : 0
    return { baseCharge, unitPrice, consumptionCost }
  }

  return (
    <div className="p-8 space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-neutral-dark">
          {isSuperAdmin ? "Facturas da empresa" : "As Minhas Faturas"}
        </h1>
        <p className="text-neutral-medium mt-2">
          {isSuperAdmin ? "Consulte as facturas da empresa seleccionada" : "Consulte e gere as suas faturas de fornecimento de água"}
        </p>
      </div>

      {stats.overdue > 0 && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>
            Tem {stats.overdue} fatura{stats.overdue !== 1 ? "s" : ""} em atraso. Por favor, regularize o pagamento o
            mais breve possível.
          </AlertDescription>
        </Alert>
      )}

      <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Total de Faturas</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-neutral-dark">{stats.total}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Pagas</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-secondary">{stats.paid}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Pendentes</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-warning">{stats.pending}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Em Atraso</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-destructive">{stats.overdue}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Montante em Dívida</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold text-neutral-dark">
              {stats.totalPending.toLocaleString("pt-PT", { minimumFractionDigits: 2 })} MT
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Faturas Recentes</CardTitle>
              <CardDescription>Lista completa das suas faturas de fornecimento de água</CardDescription>
            </div>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-40">
                <SelectValue placeholder="Filtrar por estado" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Todas</SelectItem>
                <SelectItem value="PENDING">Pendentes</SelectItem>
                <SelectItem value="PAID">Pagas</SelectItem>
                <SelectItem value="OVERDUE">Em Atraso</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="text-center py-8 text-neutral-medium">A carregar facturas...</div>
          ) : filteredInvoices.length === 0 ? (
            <div className="text-center py-8 text-neutral-medium">
              {statusFilter === "ALL" ? "Nenhuma fatura encontrada" : `Nenhuma fatura ${statusFilter.toLowerCase()}`}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>N.º da Fatura</TableHead>
                    <TableHead>Data de Emissão</TableHead>
                    <TableHead>Data de Vencimento</TableHead>
                    <TableHead>Consumo facturado (m³)</TableHead>
                    <TableHead>Montante (MT)</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredInvoices.map((invoice) => (
                    <TableRow key={invoice.id}>
                      <TableCell className="font-medium">
                        <div className="flex flex-wrap items-center gap-2">
                          {invoice.invoiceNumber}
                          {invoice.isEstimated && (
                            <Badge variant="outline">Estimativa</Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>{new Date(invoice.issuanceDate).toLocaleDateString("pt-PT")}</TableCell>
                      <TableCell>{new Date(invoice.dueDate).toLocaleDateString("pt-PT")}</TableCell>
                      <TableCell>
                        <div>{Number(invoice.billedConsumption).toFixed(2)}</div>
                        {invoice.reconciledEstimates.length > 0 ||
                        Number(invoice.consumptionCreditApplied) > 0 ||
                        Number(invoice.consumptionCreditRemaining) > 0 ? (
                          <div className="text-xs text-neutral-medium">
                            Medido: {Number(invoice.consumption).toFixed(2)} m³
                          </div>
                        ) : null}
                      </TableCell>
                      <TableCell className="font-semibold">
                        {Number(invoice.totalAmount).toLocaleString("pt-PT", { minimumFractionDigits: 2 })}
                        {Number(invoice.lateFeeAmount) > 0 && (
                          <div className="text-xs font-normal text-destructive">
                            Inclui multa de {Number(invoice.lateFeeAmount).toFixed(2)} MT
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge className={getStatusColor(invoice.status)}>{invoice.status}</Badge>
                      </TableCell>
                      <TableCell className="text-right space-x-2 flex justify-end">
                        <Button size="sm" variant="outline" className="cursor-pointer" onClick={() => openInvoiceDetails(invoice)}>
                          <Eye className="w-4 h-4" />
                        </Button>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <span
                              tabIndex={0}
                              className={`inline-flex ${
                                invoice.status === "PAID" || Number(invoice.remainingAmount) <= 0
                                  ? "cursor-not-allowed"
                                  : "cursor-pointer"
                              }`}
                            >
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleDownloadInvoice(invoice)}
                                disabled={
                                  downloadingInvoiceId === invoice.id ||
                                  invoice.status === "PAID" ||
                                  Number(invoice.remainingAmount) <= 0
                                }
                                aria-label={`Descarregar factura ${invoice.invoiceNumber}`}
                                className={
                                  invoice.status === "PAID" || Number(invoice.remainingAmount) <= 0
                                    ? "cursor-not-allowed"
                                    : "cursor-pointer"
                                }
                              >
                                {downloadingInvoiceId === invoice.id
                                  ? <Loader2 className="w-4 h-4 animate-spin" />
                                  : <Download className="w-4 h-4" />}
                              </Button>
                            </span>
                          </TooltipTrigger>
                          <TooltipContent>
                            {invoice.status === "PAID" || Number(invoice.remainingAmount) <= 0
                              ? "Esta factura já foi paga e não pode ser descarregada."
                              : "Descarregar factura"}
                          </TooltipContent>
                        </Tooltip>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {selectedInvoice && (
        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Detalhes da Fatura</DialogTitle>
              <DialogDescription>{selectedInvoice.invoiceNumber}</DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-neutral-medium">Data de Emissão</p>
                  <p className="font-semibold">{new Date(selectedInvoice.issuanceDate).toLocaleDateString("pt-PT")}</p>
                </div>
                <div>
                  <p className="text-neutral-medium">Data de Vencimento</p>
                  <p className="font-semibold">{new Date(selectedInvoice.dueDate).toLocaleDateString("pt-PT")}</p>
                </div>
              </div>

              <div className="bg-neutral-light p-4 rounded-lg space-y-3">
                {(() => {
                  const { baseCharge, unitPrice, consumptionCost } = getInvoiceCalculations(selectedInvoice)
                  return (
                    <>
                      <div className="flex justify-between">
                        <span className="text-neutral-medium">Tarifa Base</span>
                        <span className="font-semibold">{baseCharge.toFixed(2)} MT</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-neutral-medium">
                          Consumo facturado ({Number(selectedInvoice.billedConsumption).toFixed(2)} m³)
                        </span>
                        <span className="font-semibold">{consumptionCost.toFixed(2)} MT</span>
                      </div>
                      {selectedInvoice.reconciledEstimates.length > 0 ||
                      Number(selectedInvoice.consumptionCreditApplied) > 0 ||
                      Number(selectedInvoice.consumptionCreditRemaining) > 0 ? (
                        <div className="rounded-md border border-blue-200 bg-blue-50 p-3 text-sm">
                          <p className="mb-2 font-semibold">Acerto de estimativas</p>
                          <div className="space-y-1">
                            <div>
                              Consumo real medido: {Number(selectedInvoice.consumption).toFixed(2)} m³
                            </div>
                            <div>
                              Estimativas anteriormente facturadas:{" "}
                              {selectedInvoice.reconciledEstimates
                                .reduce(
                                  (sum, estimate) =>
                                    sum + Number(estimate.estimatedConsumption),
                                  0,
                                )
                                .toFixed(2)} m³
                            </div>
                            <div>
                              Estimativas descontadas agora:{" "}
                              {Number(selectedInvoice.estimatedConsumptionApplied).toFixed(2)} m³
                            </div>
                            <div>
                              Crédito anterior aplicado:{" "}
                              {Number(selectedInvoice.consumptionCreditApplied).toFixed(2)} m³
                            </div>
                            <div>
                              Crédito para a próxima leitura real:{" "}
                              {Number(selectedInvoice.consumptionCreditRemaining).toFixed(2)} m³
                            </div>
                            {selectedInvoice.reconciledEstimates.map((estimate) => (
                              <div key={estimate.estimatedInvoice.invoiceNumber}>
                                Factura estimada {estimate.estimatedInvoice.invoiceNumber}
                                {estimate.estimatedInvoice.estimatedForPeriod
                                  ? ` (${new Date(estimate.estimatedInvoice.estimatedForPeriod).toLocaleDateString("pt-PT")})`
                                  : ""}
                                : {Number(estimate.estimatedConsumption).toFixed(2)} m³
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : null}
                      {Number(selectedInvoice.lateFeeAmount) > 0 && (
                        <div className="flex justify-between text-destructive">
                          <span>Multa por atraso</span>
                          <span className="font-semibold">
                            {Number(selectedInvoice.lateFeeAmount).toFixed(2)} MT
                          </span>
                        </div>
                      )}
                      <div className="border-t border-neutral-200 pt-3 flex justify-between">
                        <span className="font-semibold">Total</span>
                        <span className="text-lg font-bold text-primary">
                          {Number(selectedInvoice.totalAmount).toLocaleString("pt-PT", { minimumFractionDigits: 2 })} MT
                        </span>
                      </div>
                    </>
                  )
                })()}
              </div>

              <div className="flex items-center gap-2 p-3 bg-blue-50 rounded-lg">
                {selectedInvoice.status === "PAID" ? (
                  <>
                    <CheckCircle className="w-5 h-5 text-green-600" />
                    <span className="text-sm font-semibold text-green-700">Paga</span>
                  </>
                ) : (
                  <>
                    <AlertCircle className="w-5 h-5 text-warning" />
                    <span className="text-sm font-semibold">Estado: {selectedInvoice.status}</span>
                  </>
                )}
              </div>

              <Button onClick={() => setIsDialogOpen(false)} className="w-full cursor-pointer">
                Fechar
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  )
}
