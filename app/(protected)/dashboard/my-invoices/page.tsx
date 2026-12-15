"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Eye, Download, AlertCircle, CheckCircle, Loader2, ChevronLeft, ChevronRight, Search } from "lucide-react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { useSessionData } from "@/lib/hooks/useSessionData"
import { toast } from "sonner"
import { isSuperAdminEmail } from "@/lib/super-admin"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

interface Invoice {
  id: string
  invoiceNumber: string
  clientName: string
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

type InvoiceFilter = "ALL" | "PENDING" | "PAID" | "PARTIAL" | "OVERDUE"

const INVOICE_PAGE_SIZE = 10

function isInvoiceFilter(value: string | null): value is InvoiceFilter {
  return value === "ALL" || value === "PENDING" || value === "PAID" ||
    value === "PARTIAL" || value === "OVERDUE"
}

function isDateInputValue(value: string | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function getLocalDateInputValue(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ""
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

function getInvoicePaymentState(invoice: Invoice) {
  const totalAmount = Number(invoice.totalAmount) || 0
  const remainingAmount = Math.max(0, Number(invoice.remainingAmount) || 0)
  const isPaid = invoice.status === "PAID" || remainingAmount <= 0
  const isPartial = !isPaid && remainingAmount < totalAmount
  const isOverdue =
    !isPaid &&
    (invoice.status === "OVERDUE" || new Date(invoice.dueDate).getTime() < Date.now())

  return { isPaid, isPartial, isOverdue }
}

export default function MyInvoicesPage() {
  const { data: session } = useSessionData()
  const isSuperAdmin = isSuperAdminEmail(session?.user?.email)
  const sessionUserId = session?.user?.id
  const sessionCompanyId = session?.user?.companyId
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null)
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [statusFilter, setStatusFilter] = useState<InvoiceFilter>("ALL")
  const [invoiceSearch, setInvoiceSearch] = useState("")
  const [dateFrom, setDateFrom] = useState("")
  const [dateTo, setDateTo] = useState("")
  const [currentPage, setCurrentPage] = useState(1)
  const [isUrlInitialized, setIsUrlInitialized] = useState(false)
  const [downloadingInvoiceId, setDownloadingInvoiceId] = useState<string | null>(null)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const requestedStatus = params.get("status")
    const requestedFrom = params.get("from")
    const requestedTo = params.get("to")
    const requestedPage = Number.parseInt(params.get("page") ?? "1", 10)
    setStatusFilter(isInvoiceFilter(requestedStatus) ? requestedStatus : "ALL")
    setDateFrom(isDateInputValue(requestedFrom) ? requestedFrom : "")
    setDateTo(isDateInputValue(requestedTo) ? requestedTo : "")
    setCurrentPage(Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1)
    setIsUrlInitialized(true)
  }, [])

  useEffect(() => {
    if (!isUrlInitialized) return
    const url = new URL(window.location.href)
    url.searchParams.set("status", statusFilter)
    if (dateFrom) url.searchParams.set("from", dateFrom)
    else url.searchParams.delete("from")
    if (dateTo) url.searchParams.set("to", dateTo)
    else url.searchParams.delete("to")
    if (currentPage > 1) url.searchParams.set("page", String(currentPage))
    else url.searchParams.delete("page")
    window.history.replaceState(window.history.state, "", url)
  }, [statusFilter, dateFrom, dateTo, currentPage, isUrlInitialized])

  useEffect(() => {
    let isActive = true
    const fetchInvoices = async () => {
      setIsLoading(true)
      try {
        const response = await fetch("/api/client/invoices")
        const data = await response.json()
        if (!response.ok) {
          throw new Error(data.error || "Falha ao carregar as facturas.")
        }
        if (isActive) setInvoices(data.invoices)
      } catch (error) {
        console.error("Error fetching invoices:", error)
        if (isActive) {
          toast.error(error instanceof Error ? error.message : "Falha ao carregar as facturas.")
        }
      } finally {
        if (isActive) setIsLoading(false)
      }
    }

    if (sessionUserId) void fetchInvoices()
    else setIsLoading(false)

    return () => {
      isActive = false
    }
  }, [sessionUserId, sessionCompanyId])

  const getStatusLabel = (invoice: Invoice) => {
    const { isPaid, isPartial, isOverdue } = getInvoicePaymentState(invoice)
    if (isPaid) return "Paga"
    if (isOverdue) return isPartial ? "Parcial em atraso" : "Em atraso"
    if (isPartial) return "Parcial"
    return "Pendente"
  }

  const getStatusColor = (invoice: Invoice) => {
    const { isPaid, isPartial, isOverdue } = getInvoicePaymentState(invoice)
    if (isPaid) return "bg-green-100 text-green-800"
    if (isOverdue) return "bg-red-100 text-red-800"
    if (isPartial) return "bg-blue-100 text-blue-800"
    return "bg-yellow-100 text-yellow-800"
  }

  const filteredInvoices = invoices.filter((invoice) => {
    const { isPaid, isPartial, isOverdue } = getInvoicePaymentState(invoice)
    const query = invoiceSearch.trim().toLocaleLowerCase()
    const matchesSearch =
      !query ||
      invoice.invoiceNumber.toLocaleLowerCase().includes(query) ||
      invoice.clientName.toLocaleLowerCase().includes(query)
    const matchesStatus =
      statusFilter === "ALL" ||
      (statusFilter === "PAID" && isPaid) ||
      (statusFilter === "PARTIAL" && isPartial) ||
      (statusFilter === "OVERDUE" && isOverdue) ||
      (statusFilter === "PENDING" && !isPaid && !isPartial && !isOverdue)
    const issueDate = getLocalDateInputValue(invoice.issuanceDate)
    return (
      matchesStatus &&
      matchesSearch &&
      (!dateFrom || issueDate >= dateFrom) &&
      (!dateTo || issueDate <= dateTo)
    )
  })

  const totalPages = Math.max(1, Math.ceil(filteredInvoices.length / INVOICE_PAGE_SIZE))
  const effectivePage = Math.min(currentPage, totalPages)
  const paginatedInvoices = filteredInvoices.slice(
    (effectivePage - 1) * INVOICE_PAGE_SIZE,
    effectivePage * INVOICE_PAGE_SIZE,
  )

  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(totalPages)
  }, [currentPage, totalPages])

  const stats = {
    total: invoices.length,
    pending: invoices.filter((invoice) => {
      const state = getInvoicePaymentState(invoice)
      return !state.isPaid && !state.isPartial && !state.isOverdue
    }).length,
    paid: invoices.filter((invoice) => getInvoicePaymentState(invoice).isPaid).length,
    partial: invoices.filter((invoice) => getInvoicePaymentState(invoice).isPartial).length,
    overdue: invoices.filter((invoice) => getInvoicePaymentState(invoice).isOverdue).length,
    totalPending: invoices
      .reduce((sum, invoice) => sum + Math.max(0, Number(invoice.remainingAmount) || 0), 0),
    averageConsumption:
      invoices.length > 0
        ? (invoices.reduce((sum, i) => sum + Number(i.consumption), 0) / invoices.length).toFixed(2)
        : "0",
  }

  const openInvoiceDetails = (invoice: Invoice) => {
    setSelectedInvoice(invoice)
    setIsDialogOpen(true)
  }

  const handleDownloadInvoice = async (
    invoice: Invoice,
    format: "a4" | "thermal",
  ) => {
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
        `/api/admin/invoices/pdf?invoiceId=${encodeURIComponent(invoice.id)}&format=${format}`,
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
          {isSuperAdmin ? "Facturas da empresa" : "As Minhas Facturas"}
        </h1>
        <p className="text-neutral-medium mt-2">
          {isSuperAdmin ? "Consulte as facturas da empresa seleccionada" : "Consulte e gere as suas facturas de fornecimento de água"}
        </p>
      </div>

      {stats.overdue > 0 && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>
            Tem {stats.overdue} factura{stats.overdue !== 1 ? "s" : ""} em atraso. Por favor, regularize o pagamento o
            mais breve possível.
          </AlertDescription>
        </Alert>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-6 gap-4">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Total de facturas</CardTitle>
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
            <CardTitle className="text-sm font-medium">Parciais</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-blue-700">{stats.partial}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Em atraso</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-destructive">{stats.overdue}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Saldo por pagar</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold text-neutral-dark">
              {stats.totalPending.toLocaleString("pt-MZ", { minimumFractionDigits: 2 })} MT
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <CardTitle>Facturas</CardTitle>
              <CardDescription>Lista completa das suas facturas de fornecimento de água</CardDescription>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
              <div className="space-y-1">
                <label htmlFor="invoice-search" className="text-sm font-medium">Pesquisar</label>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                  <Input
                    id="invoice-search"
                    value={invoiceSearch}
                    onChange={(event) => {
                      setInvoiceSearch(event.target.value)
                      setCurrentPage(1)
                    }}
                    placeholder="Nome ou nº de factura"
                    className="pl-9"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label htmlFor="invoice-status-filter" className="text-sm font-medium">Estado</label>
                <Select
                  value={statusFilter}
                  onValueChange={(value) => {
                    if (isInvoiceFilter(value)) {
                      setStatusFilter(value)
                      setCurrentPage(1)
                    }
                  }}
                >
                  <SelectTrigger id="invoice-status-filter" className="w-full sm:w-40">
                    <SelectValue placeholder="Filtrar por estado" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">Todas</SelectItem>
                    <SelectItem value="PENDING">Pendentes</SelectItem>
                    <SelectItem value="PAID">Pagas</SelectItem>
                    <SelectItem value="PARTIAL">Parciais</SelectItem>
                    <SelectItem value="OVERDUE">Em atraso</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label htmlFor="invoice-date-from" className="text-sm font-medium">Emitidas desde</label>
                <input
                  id="invoice-date-from"
                  type="date"
                  value={dateFrom}
                  onChange={(event) => {
                    setDateFrom(event.target.value)
                    setCurrentPage(1)
                  }}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm sm:w-auto"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="invoice-date-to" className="text-sm font-medium">Até</label>
                <input
                  id="invoice-date-to"
                  type="date"
                  value={dateTo}
                  onChange={(event) => {
                    setDateTo(event.target.value)
                    setCurrentPage(1)
                  }}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm sm:w-auto"
                />
              </div>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="text-center py-8 text-neutral-medium">A carregar facturas...</div>
          ) : dateFrom && dateTo && dateFrom > dateTo ? (
            <div className="text-center py-8 text-destructive">
              A data inicial não pode ser posterior à data final.
            </div>
          ) : filteredInvoices.length === 0 ? (
            <div className="text-center py-8 text-neutral-medium">
              Nenhuma factura encontrada para os filtros seleccionados.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>N.º da factura</TableHead>
                    <TableHead>Data de emissão</TableHead>
                    <TableHead>Data de vencimento</TableHead>
                    <TableHead>Consumo facturado (m³)</TableHead>
                    <TableHead>Montante (MT)</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead className="text-right">Acções</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginatedInvoices.map((invoice) => (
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
                        {Number(invoice.remainingAmount) < Number(invoice.totalAmount) &&
                          Number(invoice.remainingAmount) > 0 && (
                            <div className="text-xs font-normal text-neutral-medium">
                              Por pagar: {Number(invoice.remainingAmount).toLocaleString("pt-MZ", { minimumFractionDigits: 2 })} MT
                            </div>
                          )}
                        {Number(invoice.lateFeeAmount) > 0 && (
                          <div className="text-xs font-normal text-destructive">
                            Inclui multa de {Number(invoice.lateFeeAmount).toFixed(2)} MT
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge className={getStatusColor(invoice)}>{getStatusLabel(invoice)}</Badge>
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
                                getInvoicePaymentState(invoice).isPaid
                                  ? "cursor-not-allowed"
                                  : "cursor-pointer"
                              }`}
                            >
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    disabled={
                                      downloadingInvoiceId === invoice.id ||
                                      getInvoicePaymentState(invoice).isPaid
                                    }
                                    aria-label={`Escolher formato para imprimir a factura ${invoice.invoiceNumber}`}
                                    className={
                                      getInvoicePaymentState(invoice).isPaid
                                        ? "cursor-not-allowed"
                                        : "cursor-pointer"
                                    }
                                  >
                                    {downloadingInvoiceId === invoice.id
                                      ? <Loader2 className="w-4 h-4 animate-spin" />
                                      : <Download className="w-4 h-4" />}
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end">
                                  <DropdownMenuItem onSelect={() => void handleDownloadInvoice(invoice, "a4")}>
                                    Imprimir factura A4
                                  </DropdownMenuItem>
                                  <DropdownMenuItem onSelect={() => void handleDownloadInvoice(invoice, "thermal")}>
                                    Imprimir factura térmica (58 mm)
                                  </DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </span>
                          </TooltipTrigger>
                          <TooltipContent>
                            {getInvoicePaymentState(invoice).isPaid
                              ? "Esta factura já foi paga e não pode ser descarregada."
                              : "Escolher o formato para imprimir a factura"}
                          </TooltipContent>
                        </Tooltip>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          {!isLoading && filteredInvoices.length > 0 && !(dateFrom && dateTo && dateFrom > dateTo) && (
            <div className="mt-4 flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-neutral-medium">
                A mostrar {(effectivePage - 1) * INVOICE_PAGE_SIZE + 1}–
                {Math.min(effectivePage * INVOICE_PAGE_SIZE, filteredInvoices.length)} de {filteredInvoices.length} facturas
              </p>
              <div className="flex items-center justify-between gap-3 sm:justify-end">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
                  disabled={effectivePage <= 1}
                  aria-label="Página anterior"
                >
                  <ChevronLeft className="mr-1 h-4 w-4" />
                  Anterior
                </Button>
                <span className="text-sm text-neutral-medium">
                  Página {effectivePage} de {totalPages}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))}
                  disabled={effectivePage >= totalPages}
                  aria-label="Página seguinte"
                >
                  Seguinte
                  <ChevronRight className="ml-1 h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {selectedInvoice && (
        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Detalhes da factura</DialogTitle>
              <DialogDescription>{selectedInvoice.invoiceNumber}</DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-neutral-medium">Data de emissão</p>
                  <p className="font-semibold">{new Date(selectedInvoice.issuanceDate).toLocaleDateString("pt-PT")}</p>
                </div>
                <div>
                  <p className="text-neutral-medium">Data de vencimento</p>
                  <p className="font-semibold">{new Date(selectedInvoice.dueDate).toLocaleDateString("pt-PT")}</p>
                </div>
              </div>

              <div className="bg-neutral-light p-4 rounded-lg space-y-3">
                {(() => {
                  const { baseCharge, consumptionCost } = getInvoiceCalculations(selectedInvoice)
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
                {getInvoicePaymentState(selectedInvoice).isPaid ? (
                  <>
                    <CheckCircle className="w-5 h-5 text-green-600" />
                    <span className="text-sm font-semibold text-green-700">Paga</span>
                  </>
                ) : (
                  <>
                    <AlertCircle className="w-5 h-5 text-warning" />
                    <span className="text-sm font-semibold">Estado: {getStatusLabel(selectedInvoice)}</span>
                  </>
                )}
              </div>
              {getInvoicePaymentState(selectedInvoice).isPartial && (
                <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm">
                  <p>
                    Valor pago:{" "}
                    <strong>
                      {(Number(selectedInvoice.totalAmount) - Number(selectedInvoice.remainingAmount))
                        .toLocaleString("pt-MZ", { minimumFractionDigits: 2 })} MT
                    </strong>
                  </p>
                  <p>
                    Saldo por pagar:{" "}
                    <strong>
                      {Number(selectedInvoice.remainingAmount)
                        .toLocaleString("pt-MZ", { minimumFractionDigits: 2 })} MT
                    </strong>
                  </p>
                </div>
              )}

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
