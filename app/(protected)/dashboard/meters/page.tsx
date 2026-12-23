"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { useSessionData } from "@/lib/hooks/useSessionData";
import { useRouter } from "next/navigation";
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
import { Badge } from "@/components/ui/badge";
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
  Ban,
  ChevronLeft,
  ChevronRight,
  Edit,
  ExternalLink,
  Search,
} from "lucide-react";
import { toast } from "sonner";

interface Meter {
  id: string;
  contractId: string;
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
  contract?: {
    client?: {
      id: string;
      name: string;
      email: string;
    };
  };
}

type MeterFilterStatus = "all" | "active" | "replaced";

const METER_PAGE_SIZE = 10;

function isMeterFilterStatus(value: string | null): value is MeterFilterStatus {
  return value === "all" || value === "active" || value === "replaced";
}

function updateMetersUrl(tab: MeterFilterStatus, page: number) {
  const url = new URL(window.location.href);
  url.searchParams.set("tab", tab);
  if (page > 1) url.searchParams.set("page", String(page));
  else url.searchParams.delete("page");
  window.history.replaceState(window.history.state, "", url);
}


export default function MetersPage() {
  const { data: session } = useSessionData();
  const router = useRouter();
  const userId = session?.user?.id;
  const companyId = session?.user?.companyId;
  const userRole = session?.user?.role;
  const [meters, setMeters] = useState<Meter[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [editingMeter, setEditingMeter] = useState<Meter | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [editFormData, setEditFormData] = useState({
    status: "ACTIVE",
  });
  const [filterStatus, setFilterStatus] =
    useState<MeterFilterStatus>("all");
  const [meterSearch, setMeterSearch] = useState("");
  const [currentPage, setCurrentPage] = useState(1);

  const fetchMeters = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/meters");
      const data = await response.json();
      console.log("Fetched meters:", data.meters);
      if (!response.ok) {
        throw new Error(data.error || "Não foi possível carregar os contadores.");
      }
      setMeters(data.meters);
    } catch (error) {
      console.error("Failed to fetch meters:", error);
      toast.error(
        error instanceof Error
          ? error.message
          : "Não foi possível carregar os contadores.",
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get("tab");
    const requestedPage = Number.parseInt(params.get("page") ?? "1", 10);
    const initialTab = isMeterFilterStatus(tabParam) ? tabParam : "all";
    const initialPage =
      Number.isSafeInteger(requestedPage) && requestedPage > 0
        ? requestedPage
        : 1;
    setFilterStatus(initialTab);
    setCurrentPage(initialPage);
    updateMetersUrl(initialTab, initialPage);
  }, []);

  useEffect(() => {
    // if (!userId || userRole !== "ADMIN") return;
     if (!userId) return;
    void fetchMeters();
  }, [companyId, fetchMeters, userId, userRole]);

  const getStatusColor = (status: string) => {
    switch (status) {
      case "ACTIVE":
        return "bg-green-100 text-green-800";
      case "DAMAGED":
        return "bg-red-100 text-red-800";
      case "REPLACED":
        return "bg-blue-100 text-blue-800";
      default:
        return "bg-gray-100 text-gray-800";
    }
  };

  const handleEditMeter = (meter: Meter) => {
    setEditingMeter(meter);
    setEditFormData({
      status: meter.status,
    });
    setIsEditDialogOpen(true);
  };

  const handleUpdateMeter = async () => {
    if (!editingMeter) return;

    setIsSubmitting(true);
    try {
      const response = await fetch(`/api/admin/meters/${editingMeter.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editFormData),
      });

      if (response.ok) {
        const data = await response.json();
        setMeters(
          meters.map((m) => (m.id === editingMeter.id ? data.meter : m))
        );
        setIsEditDialogOpen(false);
        setEditingMeter(null);
        toast("Contador actualizado com sucesso");
      } else {
        toast("Erro ao actualizar contador");
      }
    } catch (error) {
      console.error("Failed to update meter:", error);
      toast("Erro ao actualizar contador");
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredMeters = useMemo(
    () =>
      meters.filter((meter) => {
        const query = meterSearch.trim().toLocaleLowerCase();
        const matchesSearch =
          !query ||
          meter.meterNumber.toLocaleLowerCase().includes(query) ||
          meter.serialNumber.toLocaleLowerCase().includes(query) ||
          meter.contract?.client?.name.toLocaleLowerCase().includes(query);
        const matchesStatus =
          filterStatus === "all" ||
          (filterStatus === "active"
            ? meter.isCurrentMeter && meter.status === "ACTIVE"
            : !meter.isCurrentMeter);
        return matchesSearch && matchesStatus;
      }),
    [filterStatus, meterSearch, meters],
  );
  const activeMeterCount = meters.filter(
    (meter) => meter.isCurrentMeter && meter.status === "ACTIVE",
  ).length;
  const totalPages = Math.ceil(filteredMeters.length / METER_PAGE_SIZE);
  const visibleMeters = filteredMeters.slice(
    (currentPage - 1) * METER_PAGE_SIZE,
    currentPage * METER_PAGE_SIZE,
  );

  useEffect(() => {
    if (!isLoading && currentPage > Math.max(totalPages, 1)) {
      const lastPage = Math.max(totalPages, 1);
      setCurrentPage(lastPage);
      updateMetersUrl(filterStatus, lastPage);
    }
  }, [currentPage, filterStatus, isLoading, totalPages]);

  const handleFilterChange = (status: MeterFilterStatus) => {
    setFilterStatus(status);
    setCurrentPage(1);
    updateMetersUrl(status, 1);
  };

  const handlePageChange = (page: number) => {
    setCurrentPage(page);
    updateMetersUrl(filterStatus, page);
  };

  return (
    <div className="p-8 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-neutral-dark">
            Contadores de Água
          </h1>
          <p className="text-neutral-medium mt-2">
            Gerir e consultar histórico de contadores
          </p>
        </div>
      </div>

      <div className="flex gap-2">
        <Button
          variant={filterStatus === "all" ? "default" : "outline"}
          onClick={() => handleFilterChange("all")}
        >
          Todos ({meters.length})
        </Button>
        <Button
          variant={filterStatus === "active" ? "default" : "outline"}
          onClick={() => handleFilterChange("active")}
        >
          Activos ({activeMeterCount})
        </Button>
        <Button
          variant={filterStatus === "replaced" ? "default" : "outline"}
          onClick={() => handleFilterChange("replaced")}
        >
          Histórico ({meters.filter((m) => !m.isCurrentMeter).length})
        </Button>
      </div>
      <div className="relative w-full max-w-md">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-medium" />
        <Input
          value={meterSearch}
          onChange={(event) => {
            setMeterSearch(event.target.value);
            setCurrentPage(1);
          }}
          placeholder="Pesquisar por cliente ou nº de contador..."
          className="pl-9"
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>
            {filterStatus === "all" && "Todos os Contadores"}
            {filterStatus === "active" && "Contadores Activos"}
            {filterStatus === "replaced" && "Histórico de Contadores"}
          </CardTitle>
          <CardDescription>
            {filterStatus === "all" &&
              "Lista completa de todos os contadores registados"}
            {filterStatus === "active" && "Contadores actualmente em serviço"}
            {filterStatus === "replaced" &&
              "Contadores substituídos ou removidos de serviço"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="text-center py-8 text-neutral-medium">
              Carregando contadores...
            </div>
          ) : filteredMeters.length === 0 ? (
            <div className="text-center py-8 text-neutral-medium">
              {filterStatus === "all" && "Nenhum contador encontrado"}
              {filterStatus === "active" && "Nenhum contador activo encontrado"}
              {filterStatus === "replaced" && "Nenhum contador no histórico"}
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Nº Contador</TableHead>
                      <TableHead>Nº Série</TableHead>
                      <TableHead>Cliente</TableHead>
                      <TableHead>Estado</TableHead>
                      <TableHead>Última Leitura</TableHead>
                      <TableHead>Data de Instalação</TableHead>
                      {filterStatus !== "active" && (
                        <TableHead>Data de Substituição</TableHead>
                      )}
                      <TableHead className="text-right">Acções</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {visibleMeters.map((meter) => (
                    <TableRow key={meter.id}>
                      <TableCell className="font-medium">
                        {meter.meterNumber}
                      </TableCell>
                      <TableCell>{meter.serialNumber}</TableCell>
                      <TableCell>
                        {meter.contract?.client? (
                          <button
                            onClick={() =>
                              router.push(
                                `/dashboard/clients/${
                                  meter.contract!.client!.id
                                }`
                              )
                            }
                            className="text-primary hover:underline flex items-center gap-1 cursor-pointer"
                          >
                            {meter.contract.client.name}
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        ) : (
                          "-"
                        )}
                      </TableCell>

                      <TableCell>
                        <div className="space-y-1">
                          <Badge className={getStatusColor(meter.status)}>
                            {meter.status === "ACTIVE"
                              ? "Activo"
                              : meter.status === "DAMAGED"
                              ? "Danificado"
                              : meter.status === "REPLACED"
                              ? "Substituído"
                              : meter.status}
                          </Badge>
                          {meter.isCurrentMeter && (
                            <Badge variant="outline" className="block">
                              Actual
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>{meter.lastReading} m³</TableCell>
                      <TableCell>
                        {new Date(meter.installationDate).toLocaleDateString(
                          "pt-PT"
                        )}
                      </TableCell>
                      {filterStatus !== "active" && (
                        <TableCell>
                          {meter.replacedAt
                            ? new Date(meter.replacedAt).toLocaleDateString(
                                "pt-PT"
                              )
                            : "-"}
                        </TableCell>
                      )}
                      <TableCell className="text-right">
                        {meter.status === "REPLACED" ? (
                          <Button size="sm" variant="outline" className="cursor-not-allowed">
                            <Ban className="w-4 h-4"/>
                          </Button>
                        ) : (
                          <Button
                          size="sm"
                          variant="outline"
                          className="cursor-pointer"
                          onClick={() => handleEditMeter(meter)}
                        >
                          <Edit className="w-4 h-4" />
                        </Button>
                        )

                            }
                      </TableCell>
                    </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-neutral-medium">
                  {filteredMeters.length} registos · Página {currentPage} de{" "}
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

      <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Editar Contador</DialogTitle>
            <DialogDescription>
              Actualizar informações do contador {editingMeter?.meterNumber}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="meter-number">Nº Contador</Label>
              <Input
                id="meter-number"
                value={editingMeter?.meterNumber || ""}
                disabled
              />
            </div>
            <div>
              <Label htmlFor="serial-number">Nº Série</Label>
              <Input
                id="serial-number"
                value={editingMeter?.serialNumber || ""}
                disabled
              />
            </div>
            <div>
              <Label htmlFor="edit-status">Estado</Label>
              <Select
                value={editFormData.status}
                onValueChange={(value) =>
                  setEditFormData({ ...editFormData, status: value })
                }
              >
                <SelectTrigger id="edit-status">
                  <SelectValue placeholder="Seleccionar estado" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ACTIVE">Activo</SelectItem>
                  <SelectItem value="DAMAGED">Danificado</SelectItem>
                  <SelectItem value="REPLACED">Substituído</SelectItem>
                  <SelectItem value="INACTIVE">Inactivo</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Button
              onClick={handleUpdateMeter}
              className="w-full"
              disabled={isSubmitting}
            >
              {isSubmitting ? "A actualizar..." : "Actualizar Contador"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
