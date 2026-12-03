"use client"

import { useState, useEffect, useMemo } from "react"
import { useSessionData } from "@/lib/hooks/useSessionData";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import {
  ChevronLeft,
  ChevronRight,
  Droplet,
  AlertTriangle,
  CheckCircle,
} from "lucide-react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { toast } from "sonner";
import { isSuperAdminEmail } from "@/lib/super-admin";

interface Meter {
  id: string
  meterNumber: string
  serialNumber: string
  status: string
  lastReading: number
  lastReadingDate: string | null
  installationDate: string
  replacementDate?: string | null
}

interface MeterStats {
  totalMeters: number
  activeMeters: number
  inactiveMeters: number
  damagedMeters: number
  averageDailyUsage: number
}

const METER_PAGE_SIZE = 10

export default function MyMetersPage() {
  const { data: session } = useSessionData()
  const isSuperAdmin = isSuperAdminEmail(session?.user?.email)
  const userId = session?.user?.id
  const companyId = session?.user?.companyId
  const userRole = session?.user?.role
  const [meters, setMeters] = useState<Meter[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [selectedMeter, setSelectedMeter] = useState<Meter | null>(null)
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [currentPage, setCurrentPage] = useState(1)

  useEffect(() => {
    const requestedPage = Number.parseInt(
      new URLSearchParams(window.location.search).get("page") ?? "1",
      10,
    )
    setCurrentPage(
      Number.isSafeInteger(requestedPage) && requestedPage > 0
        ? requestedPage
        : 1,
    )
  }, [])

  useEffect(() => {
    if (!userId || userRole !== "ADMIN") return;
    let active = true;
    setIsLoading(true)
    const fetchMeters = async () => {
      try {
        const response = await fetch("/api/client/meters")
        const data = await response.json()
        if (!response.ok) {
          throw new Error(data.error || "Não foi possível carregar os contadores.")
        }
        if (active) setMeters(data.meters || [])
      } catch (error) {
        console.error("Erro ao carregar contadores:", error)
        if (active) {
          toast.error(
            error instanceof Error
              ? error.message
              : "Falha ao carregar contadores",
          )
        }
      } finally {
        if (active) setIsLoading(false)
      }
    }

    void fetchMeters()
    return () => {
      active = false
    }
  }, [companyId, userId, userRole])

  const getStatusColor = (status: string) => {
    switch (status) {
      case "ACTIVE":
        return "bg-green-100 text-green-800"
      case "DAMAGED":
        return "bg-red-100 text-red-800"
      case "INACTIVE":
        return "bg-gray-100 text-gray-800"
      case "REPLACED":
        return "bg-blue-100 text-blue-800"
      default:
        return "bg-gray-100 text-gray-800"
    }
  }

  const stats: MeterStats = {
    totalMeters: meters.length,
    activeMeters: meters.filter((m) => m.status === "ACTIVE").length,
    inactiveMeters: meters.filter((m) => m.status === "INACTIVE").length,
    damagedMeters: meters.filter((m) => m.status === "DAMAGED").length,
    averageDailyUsage: 0,
  }

  const damagedMeters = meters.filter((m) => m.status === "DAMAGED")
  const totalPages = Math.ceil(meters.length / METER_PAGE_SIZE)
  const visibleMeters = useMemo(
    () =>
      meters.slice(
        (currentPage - 1) * METER_PAGE_SIZE,
        currentPage * METER_PAGE_SIZE,
      ),
    [currentPage, meters],
  )

  useEffect(() => {
    if (!isLoading && currentPage > Math.max(totalPages, 1)) {
      const lastPage = Math.max(totalPages, 1)
      setCurrentPage(lastPage)
      const url = new URL(window.location.href)
      if (lastPage > 1) url.searchParams.set("page", String(lastPage))
      else url.searchParams.delete("page")
      window.history.replaceState(window.history.state, "", url)
    }
  }, [currentPage, isLoading, totalPages])

  const handlePageChange = (page: number) => {
    setCurrentPage(page)
    const url = new URL(window.location.href)
    if (page > 1) url.searchParams.set("page", String(page))
    else url.searchParams.delete("page")
    window.history.replaceState(window.history.state, "", url)
  }

  const openMeterDetails = (meter: Meter) => {
    setSelectedMeter(meter)
    setIsDialogOpen(true)
  }

  const getInstallationAge = (date: string) => {
    const installed = new Date(date)
    const now = new Date()
    const years = now.getFullYear() - installed.getFullYear()
    const months = now.getMonth() - installed.getMonth()

    if (months < 0) return `${years - 1} ano${years - 1 !== 1 ? "s" : ""}`
    if (years === 0) return `${months} mês${months !== 1 ? "es" : ""}`
    return `${years} ano${years !== 1 ? "s" : ""} ${months > 0 ? months + " mês" + (months !== 1 ? "es" : "") : ""}`
  }

  return (
    <div className="p-8 space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-neutral-dark">
          {isSuperAdmin ? "Contadores da empresa" : "Os Meus Contadores"}
        </h1>
        <p className="text-neutral-medium mt-2">
          {isSuperAdmin ? "Consulte os contadores da empresa seleccionada" : "Monitore e gere todos os seus contadores de água"}
        </p>
      </div>

      {damagedMeters.length > 0 && (
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>
            Tem {damagedMeters.length} contador{damagedMeters.length !== 1 ? "es" : ""} danificado{damagedMeters.length !== 1 ? "s" : ""}.  
            Por favor, reporte-os para reparação ou substituição.
          </AlertDescription>
        </Alert>
      )}

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Total de Contadores</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-primary flex items-center gap-2">
              <Droplet className="w-6 h-6" />
              {stats.totalMeters}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Ativos</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-secondary">{stats.activeMeters}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Inativos</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-neutral-dark">{stats.inactiveMeters}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Danificados</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-destructive">{stats.damagedMeters}</div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Os Seus Contadores</CardTitle>
          <CardDescription>Lista completa dos seus contadores de água</CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="text-center py-8 text-neutral-medium">A carregar contadores...</div>
          ) : meters.length === 0 ? (
            <div className="text-center py-8 text-neutral-medium">Nenhum contador encontrado</div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Número do Contador</TableHead>
                      <TableHead>Número de Série</TableHead>
                      <TableHead>Estado</TableHead>
                      <TableHead>Data de Instalação</TableHead>
                      <TableHead>Última Leitura</TableHead>
                      <TableHead>Data da Última Leitura</TableHead>
                      <TableHead className="text-right">Detalhes</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {visibleMeters.map((meter) => (
                      <TableRow key={meter.id} className={meter.status === "DAMAGED" ? "bg-red-50" : ""}>
                        <TableCell className="font-medium">{meter.meterNumber}</TableCell>
                        <TableCell className="text-sm">{meter.serialNumber}</TableCell>
                        <TableCell>
                          <Badge className={getStatusColor(meter.status)}>{meter.status}</Badge>
                        </TableCell>
                        <TableCell>{new Date(meter.installationDate).toLocaleDateString()}</TableCell>
                        <TableCell className="font-semibold">{meter.lastReading} m³</TableCell>
                        <TableCell>
                          {meter.lastReadingDate ? (
                            new Date(meter.lastReadingDate).toLocaleDateString()
                          ) : (
                            <Badge variant="outline" className="bg-yellow-50">
                              Pendente
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button size="sm" variant="outline" onClick={() => openMeterDetails(meter)} className="cursor-pointer">
                            Ver
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-neutral-medium">
                  {meters.length} registos · Página {currentPage} de{" "}
                  {Math.max(totalPages, 1)}
                </p>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={currentPage <= 1}
                    onClick={() => handlePageChange(currentPage - 1)}
                  >
                    <ChevronLeft className="mr-1 h-4 w-4" />
                    Anterior
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={currentPage >= totalPages}
                    onClick={() => handlePageChange(currentPage + 1)}
                  >
                    Seguinte
                    <ChevronRight className="ml-1 h-4 w-4" />
                  </Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {selectedMeter && (
        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Detalhes do Contador</DialogTitle>
              <DialogDescription>{selectedMeter.meterNumber}</DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-neutral-medium">Número de Série</p>
                  <p className="font-semibold">{selectedMeter.serialNumber}</p>
                </div>
                <div>
                  <p className="text-neutral-medium">Estado</p>
                  <Badge className={getStatusColor(selectedMeter.status)}>{selectedMeter.status}</Badge>
                </div>
              </div>

              <div className="space-y-3 bg-neutral-light p-4 rounded-lg">
                <div>
                  <p className="text-xs font-semibold text-neutral-medium uppercase">Instalação</p>
                  <p className="text-sm">
                    {new Date(selectedMeter.installationDate).toLocaleDateString()} (
                    {getInstallationAge(selectedMeter.installationDate)} atrás)
                  </p>
                </div>

                <div className="border-t border-neutral-200 pt-3">
                  <p className="text-xs font-semibold text-neutral-medium uppercase">Última Leitura</p>
                  <p className="text-lg font-bold text-primary">{selectedMeter.lastReading} m³</p>
                  {selectedMeter.lastReadingDate && (
                    <p className="text-xs text-neutral-medium">
                      {new Date(selectedMeter.lastReadingDate).toLocaleDateString()}
                    </p>
                  )}
                </div>

                {selectedMeter.replacementDate && (
                  <div className="border-t border-neutral-200 pt-3">
                    <p className="text-xs font-semibold text-neutral-medium uppercase">Data de Substituição</p>
                    <p className="text-sm">{new Date(selectedMeter.replacementDate).toLocaleDateString()}</p>
                  </div>
                )}
              </div>

              {selectedMeter.status === "ACTIVE" && (
                <div className="flex items-center gap-2 p-3 bg-green-50 rounded-lg">
                  <CheckCircle className="w-5 h-5 text-green-600" />
                  <span className="text-sm font-semibold text-green-700">Em funcionamento normal</span>
                </div>
              )}

              {selectedMeter.status === "DAMAGED" && (
                <Alert variant="destructive">
                  <AlertTriangle className="h-4 w-4" />
                  <AlertDescription>
                    Por favor, contacte o suporte para reportar este contador danificado para reparação ou substituição.
                  </AlertDescription>
                </Alert>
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
