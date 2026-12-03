"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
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
import {
  Plus,
  Edit,
  Trash2,
  ChevronDown,
  ChevronUp,
  Calendar,
  Mail,
  Phone,
  MapPin,
  Search,
  LoaderCircle,
  Eye,
} from "lucide-react";
import { toast } from "sonner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import Link from "next/link";
import { isValidEmail } from "@/lib/email";
import {
  MOZAMBIQUE_PHONE_ERROR,
  isValidMozambiquePhone,
} from "@/lib/mozambique-contact";

interface Meter {
  id: string;
  meterNumber: string;
  serialNumber: string;
  status: string;
  installationDate: string;
  isCurrentMeter: boolean;
  cutConfirmedAt: string | null;
}

interface ClientCutNotice {
  id: string;
  source: "AUTOMATIC" | "EXCEL_IMPORT" | "MANUAL";
  status: "PENDING" | "DELIVERED" | "RESOLVED" | "CANCELED";
  createdAt: string;
}

interface ClientCutOrder {
  id: string;
  status: "PENDING" | "COMPLETED" | "CANCELED";
  createdAt: string;
  meter: { meterNumber: string };
}

interface Client {
  id: string;
  name: string;
  email: string | null;
  phone: string;
  address: string;
  isActive: boolean;
  connectionDate: string;
  hasLinkedRecords: boolean;
  cutNotices: ClientCutNotice[];
  cutOrders: ClientCutOrder[];
  contracts: {
    id: string;
    contractNumber: number;
    meters: Meter[];
  }[]; // 👈 AGORA É ARRAY
}

type ClientsTab = "all" | "cut-related" | "cut-confirmed";

const CLIENT_PAGE_SIZE = 10;

function isClientsTab(value: string | null): value is ClientsTab {
  return value === "all" || value === "cut-related" || value === "cut-confirmed";
}

function updateClientsUrl(tab: ClientsTab, page: number, search: string) {
  const url = new URL(window.location.href);
  url.searchParams.set("tab", tab);
  if (page > 1) url.searchParams.set("page", String(page));
  else url.searchParams.delete("page");
  if (search.trim()) url.searchParams.set("search", search.trim());
  else url.searchParams.delete("search");
  window.history.replaceState(window.history.state, "", url);
}

function getClientCutFlags(client: Client) {
  const hasCutNotice = client.cutNotices.some(
    (notice) =>
      notice.status !== "RESOLVED" && notice.status !== "CANCELED",
  );
  const hasCutOrder = client.cutOrders.some(
    (order) => order.status !== "CANCELED",
  );
  const hasAutomaticNotice = client.cutNotices.some(
    (notice) =>
      notice.source === "AUTOMATIC" &&
      notice.status !== "RESOLVED" &&
      notice.status !== "CANCELED",
  );
  const hasConfirmedCut = client.contracts.some((contract) =>
    contract.meters.some(
      (meter) =>
        Boolean(meter.cutConfirmedAt) ||
        (hasAutomaticNotice &&
          meter.isCurrentMeter &&
          meter.status === "INACTIVE"),
    ),
  );

  return { hasCutNotice, hasCutOrder, hasConfirmedCut };
}

function matchesClientSearch(client: Client, search: string) {
  const term = search
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase();
  if (!term) return true;

  const values = [
    client.name,
    ...client.contracts.map((contract) => contract.contractNumber),
    ...client.contracts.flatMap((contract) =>
      contract.meters.map((meter) => meter.meterNumber),
    ),
    ...client.cutOrders.map((order) => order.meter.meterNumber),
  ];
  return values.some((value) =>
    String(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .toLocaleLowerCase().includes(term),
  );
}

export default function ClientsPage() {
  const { data: session } = useSessionData();
  const userId = session?.user?.id;
  const companyId = session?.user?.companyId;
  const userRole = session?.user?.role;
  const [clients, setClients] = useState<Client[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isNewClient, setIsNewClient] = useState(false);
  const [expandedClientId, setExpandedClientId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [activeTab, setActiveTab] = useState<ClientsTab>("all");
  const [isUrlInitialized, setIsUrlInitialized] = useState(false);
  const [isNewMeter, setIsNewMeter] = useState(true);
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    phone: "",
    address: "",
    meterNumber: "",
    serialNumber: "",
    nrContrato: 0,
    currentReading: "0",
  });

  const fetchClients = useCallback(async () => {
    try {
      setIsLoading(true);
      const response = await fetch("/api/admin/clients?all=true", {
        cache: "no-store",
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Não foi possível carregar os clientes.");
      }
      setClients(data.clients || []);
    } catch (error) {
      console.error("Failed to fetch clients:", error);
      toast.error(
        error instanceof Error
          ? error.message
          : "Não foi possível carregar os clientes.",
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get("tab");
    const requestedPage = Number.parseInt(params.get("page") ?? "1", 10);
    const initialTab = isClientsTab(tabParam) ? tabParam : "all";
    const initialPage =
      Number.isSafeInteger(requestedPage) && requestedPage > 0
        ? requestedPage
        : 1;
    const initialSearch = params.get("search") ?? "";
    setActiveTab(initialTab);
    setCurrentPage(initialPage);
    setSearchQuery(initialSearch);
    updateClientsUrl(initialTab, initialPage, initialSearch);
    setIsUrlInitialized(true);
  }, []);

  useEffect(() => {
    if (!userId || userRole !== "ADMIN" || !isUrlInitialized) return;
    void fetchClients();
  }, [companyId, fetchClients, isUrlInitialized, userId, userRole]);

  const handleSearch = (value: string) => {
    setSearchQuery(value);
    setCurrentPage(1);
    setExpandedClientId(null);
    updateClientsUrl(activeTab, 1, value);
  };

  const handleTabChange = (tab: ClientsTab) => {
    setActiveTab(tab);
    setCurrentPage(1);
    setExpandedClientId(null);
    updateClientsUrl(tab, 1, searchQuery);
  };

  const handlePageChange = (page: number) => {
    setCurrentPage(page);
    updateClientsUrl(activeTab, page, searchQuery);
  };

  const cutRelatedClients = useMemo(
    () =>
      clients.filter((client) => {
        const flags = getClientCutFlags(client);
        return flags.hasCutNotice || flags.hasCutOrder || flags.hasConfirmedCut;
      }),
    [clients],
  );
  const confirmedCutClients = useMemo(
    () =>
      clients.filter((client) => getClientCutFlags(client).hasConfirmedCut),
    [clients],
  );
  const filteredClients = useMemo(() => {
    const tabClients =
      activeTab === "cut-related"
        ? cutRelatedClients
        : activeTab === "cut-confirmed"
          ? confirmedCutClients
          : clients;
    return tabClients.filter((client) =>
      matchesClientSearch(client, searchQuery),
    );
  }, [activeTab, clients, confirmedCutClients, cutRelatedClients, searchQuery]);
  const totalPages = Math.ceil(filteredClients.length / CLIENT_PAGE_SIZE);
  const visibleClients = filteredClients.slice(
    (currentPage - 1) * CLIENT_PAGE_SIZE,
    currentPage * CLIENT_PAGE_SIZE,
  );

  useEffect(() => {
    if (!isLoading && currentPage > Math.max(totalPages, 1)) {
      const lastPage = Math.max(totalPages, 1);
      setCurrentPage(lastPage);
      updateClientsUrl(activeTab, lastPage, searchQuery);
    }
  }, [activeTab, currentPage, isLoading, searchQuery, totalPages]);

  const handleToggleNewMeter = (checked: boolean) => {
    setIsNewMeter(checked);

    // Se É cliente novo → leitura = 0
    if (checked) {
      setFormData((prev) => ({
        ...prev,
        currentReading: "0",
      }));
    }
  };

  const handleReadingChange = (value: number) => {
    setFormData((prev) => ({
      ...prev,
      currentReading: value.toString(),
    }));
  };

  const handleAddClient = async () => {
    if (
      !formData.name ||
      !formData.email ||
      !formData.phone ||
      !formData.address
    ) {
      toast("Por favor preencha todos os campos do cliente");
      return;
    }
    if (!isValidEmail(formData.email)) {
      toast("Introduza um endereço de e-mail válido");
      return;
    }
    if (!isValidMozambiquePhone(formData.phone)) {
      toast(MOZAMBIQUE_PHONE_ERROR);
      return;
    }

    setIsNewClient(true);

    try {
      const response = await fetch("/api/admin/clients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });

      if (response.ok) {
        void fetchClients();
        setFormData({
          name: "",
          email: "",
          phone: "",
          address: "",
          meterNumber: "",
          serialNumber: "",
          nrContrato: 0,
          currentReading: "0",
        });
        setIsDialogOpen(false);
        toast("Cliente e contador registados com sucesso");
      } else {
        const error = await response.json();
        toast(`Erro: ${error.error}`);
      }
    } catch (error) {
      console.error("Failed to add client:", error);
      toast("Erro ao registar cliente");
    }

    setIsNewClient(false);
  };

  const handleEditClient = (client: Client) => {
    setEditingClient(client);
    setFormData({
      name: client.name,
      email: client.email ?? "",
      phone: client.phone,
      address: client.address,
      meterNumber: "",
      serialNumber: "",
      nrContrato: client.contracts[0]?.contractNumber || 0,
      currentReading: client.contracts[0]?.meters[0].meterNumber || "0",
    });
    setIsEditDialogOpen(true);
  };

  const handleUpdateClient = async () => {
    if (!editingClient) return;
    if (!isValidEmail(formData.email)) {
      toast("Introduza um endereço de e-mail válido");
      return;
    }
    if (!isValidMozambiquePhone(formData.phone)) {
      toast(MOZAMBIQUE_PHONE_ERROR);
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch(`/api/admin/clients/${editingClient.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: formData.name,
          email: formData.email,
          phone: formData.phone,
          address: formData.address,
        }),
      });

      if (response.ok) {
        void fetchClients();
        setIsEditDialogOpen(false);
        setEditingClient(null);
        toast("Cliente actualizado com sucesso");
      } else {
        const error = await response.json();
        toast(error.error || "Erro ao actualizar cliente");
      }
    } catch (error) {
      console.error("Failed to update client:", error);
      toast("Erro ao actualizar cliente");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteClient = async (clientId: string) => {
    if (!confirm("Tem certeza que deseja eliminar este cliente?")) return;

    try {
      const response = await fetch(`/api/admin/clients/${clientId}`, {
        method: "DELETE",
      });

      if (response.ok) {
        void fetchClients();
        toast("Cliente eliminado com sucesso");
      } else {
        const result = await response.json().catch(() => null);
        toast(result?.error || "Erro ao eliminar cliente");
      }
    } catch (error) {
      console.error("Failed to delete client:", error);
      toast("Erro ao eliminar cliente");
    }
  };

  return (
    <div className="p-8 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Clientes</h1>
          <p className="mt-2">
            Gerir clientes e respectivos contadores de água
          </p>
        </div>
        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogTrigger asChild>
            <Button className="gap-2 cursor-pointer">
              <Plus className="w-4 h-4" />
              Registar cliente
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-2xl">
            <DialogHeader>
              <DialogTitle>Adicionar Novo Cliente</DialogTitle>
              <DialogDescription>
                Registar cliente e contador inicial no sistema
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-6">
              <div>
                <h3 className="font-semibold text-sm mb-4">
                  Informações do Cliente
                </h3>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="name">Nome Completo</Label>
                    <Input
                      id="name"
                      value={formData.name}
                      onChange={(e) =>
                        setFormData({ ...formData, name: e.target.value })
                      }
                      placeholder="João Silva"
                    />
                  </div>
                  <div>
                    <Label htmlFor="email">Email</Label>
                    <Input
                      id="email"
                      type="email"
                      required
                      value={formData.email}
                      onChange={(e) =>
                        setFormData({ ...formData, email: e.target.value })
                      }
                      placeholder="joao@example.com"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4 mt-4">
                  <div>
                    <Label htmlFor="phone">Telefone</Label>
                    <Input
                      id="phone"
                      type="tel"
                      inputMode="tel"
                      value={formData.phone}
                      onChange={(e) =>
                        setFormData({ ...formData, phone: e.target.value })
                      }
                      placeholder="+258 84 176 5234"
                    />
                  </div>
                  <div>
                    <Label htmlFor="address">Morada</Label>
                    <Input
                      id="address"
                      value={formData.address}
                      onChange={(e) =>
                        setFormData({ ...formData, address: e.target.value })
                      }
                      placeholder="Rua nº 123"
                    />
                  </div>
                </div>
              </div>

              <div className="border-t pt-4">
                <h3 className="font-semibold text-sm mb-4">Contador Inicial</h3>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="meterNumber">Número do Contador</Label>
                    <Input
                      id="meterNumber"
                      value={formData.meterNumber}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          meterNumber: e.target.value,
                        })
                      }
                      placeholder="CTR-001"
                    />
                  </div>
                  <div>
                    <Label htmlFor="serialNumber">Número de Série</Label>
                    <Input
                      id="serialNumber"
                      value={formData.serialNumber}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          serialNumber: e.target.value,
                        })
                      }
                      placeholder="SN-2024-001"
                    />
                  </div>
                </div>

                {/* Checkbox */}
                <div className="flex items-center gap-2 mt-4">
                  <input
                    type="checkbox"
                    id="newMeter"
                    checked={isNewMeter}
                    onChange={(e) => handleToggleNewMeter(e.target.checked)}
                    className="w-4 h-4"
                  />
                  <Label htmlFor="newMeter" className="text-sm">
                    Cliente novo com contador? (Se não, leitura actual será 0)
                  </Label>
                </div>

                {/* Leitura atual */}
                <div className="mt-2">
                  <Label htmlFor="currentReading">Leitura Actual</Label>
                  <Input
                    id="currentReading"
                    type="number"
                    value={formData.currentReading}
                    onChange={(e) =>
                      handleReadingChange(Number(e.target.value))
                    }
                    disabled={isNewMeter} // Se é novo → não permite digitar
                    placeholder="0"
                  />
                </div>
              </div>

              <Button
                onClick={handleAddClient}
                className="w-full cursor-pointer"
                disabled={isNewClient}
              >
                {isNewClient ? <><LoaderCircle className="animate-spin h-4 w-4"/> A registar... </> : "Registar Cliente e Contador"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>
            {activeTab === "all"
              ? "Todos os Clientes"
              : activeTab === "cut-related"
                ? "Clientes com avisos ou ordens de corte"
                : "Clientes com corte confirmado"}
          </CardTitle>
          <CardDescription>
            Consulte clientes, avisos e ordens de corte. A confirmação de corte
            identifica os clientes cujo contador foi desligado.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div
            role="tablist"
            aria-label="Filtrar clientes"
            className="flex flex-wrap gap-2"
          >
            <Button
              type="button"
              role="tab"
              aria-selected={activeTab === "all"}
              variant={activeTab === "all" ? "default" : "outline"}
              onClick={() => handleTabChange("all")}
            >
              Todos ({clients.length})
            </Button>
            <Button
              type="button"
              role="tab"
              aria-selected={activeTab === "cut-related"}
              variant={activeTab === "cut-related" ? "default" : "outline"}
              onClick={() => handleTabChange("cut-related")}
            >
              Avisos / ordens ({cutRelatedClients.length})
            </Button>
            <Button
              type="button"
              role="tab"
              aria-selected={activeTab === "cut-confirmed"}
              variant={activeTab === "cut-confirmed" ? "default" : "outline"}
              onClick={() => handleTabChange("cut-confirmed")}
            >
              Cortados confirmados ({confirmedCutClients.length})
            </Button>
          </div>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" />
            <Input
              placeholder="Pesquisar por nome, contrato ou contador..."
              value={searchQuery}
              onChange={(e) => handleSearch(e.target.value)}
              className="pl-10"
            />
          </div>

          {isLoading ? (
            <div className="text-center py-8">Carregando clientes...</div>
          ) : filteredClients.length === 0 ? (
            <div className="text-center py-8">
              {activeTab === "cut-confirmed"
                ? "Nenhum cliente com corte confirmado encontrado."
                : activeTab === "cut-related"
                  ? "Nenhum cliente com aviso ou ordem de corte encontrado."
                  : "Nenhum cliente encontrado."}
            </div>
          ) : (
            <>
              <div className="text-sm text-gray-500 mb-4">
                Mostrando {visibleClients.length} de {filteredClients.length} clientes (Página{" "}
                {currentPage} de {totalPages})
              </div>

              <div className="space-y-4">
                {visibleClients.map((client) => (
                  <div
                    key={client.id}
                    className="border rounded-lg overflow-hidden"
                  >
                    <div className="flex items-center justify-between p-4 bg-neutral-light hover:bg-neutral-lighter transition-colors">
                      <div className="flex items-center gap-4 flex-1">
                        <button
                          onClick={() =>
                            setExpandedClientId(
                              expandedClientId === client.id ? null : client.id
                            )
                          }
                          className="p-1"
                        >
                          {expandedClientId === client.id ? (
                            <ChevronUp className="w-5 h-5 cursor-pointer" />
                          ) : (
                            <ChevronDown className="w-5 h-5 cursor-pointer" />
                          )}
                        </button>
                        <div className="flex-1">
                          <div className="font-medium">{client.name}</div>
                          <div className="font-semibold">
                            Nr de Contrato:{" "}
                            {client.contracts[0]?.contractNumber ?? "—"}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge
                            className={
                              client.isActive
                                ? "bg-green-100 text-green-800"
                                : "bg-gray-100 text-gray-800"
                            }
                          >
                            {client.isActive ? "Activo" : "Inactivo"}
                          </Badge>
                          {getClientCutFlags(client).hasCutNotice && (
                            <Badge variant="destructive">Aviso de corte</Badge>
                          )}
                          {getClientCutFlags(client).hasCutOrder && (
                            <Badge variant="outline">Ordem de corte</Badge>
                          )}
                          {getClientCutFlags(client).hasConfirmedCut && (
                            <Badge className="bg-red-100 text-red-800">
                              Corte confirmado
                            </Badge>
                          )}
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          asChild
                          className="cursor-pointer"
                        >
                          <Link href={`/dashboard/clients/${client.id}`}>
                            <Eye className="mr-1 h-4 w-4" />
                            Ver ficha
                          </Link>
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleEditClient(client)}
                          className="cursor-pointer"
                        >
                          <Edit className="w-4 h-4" />
                        </Button>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <span
                              tabIndex={0}
                              className={`inline-flex ${
                                client.hasLinkedRecords ? "cursor-not-allowed" : "cursor-pointer"
                              }`}
                            >
                              <Button
                                size="sm"
                                variant="outline"
                                className={`text-red-600 bg-transparent ${
                                  client.hasLinkedRecords ? "cursor-not-allowed" : "cursor-pointer"
                                }`}
                                disabled={client.hasLinkedRecords}
                                onClick={() => handleDeleteClient(client.id)}
                              >
                                <Trash2 className="w-4 h-4" />
                              </Button>
                            </span>
                          </TooltipTrigger>
                          <TooltipContent>
                            {client.hasLinkedRecords
                              ? "Este cliente tem contadores, leituras, facturas ou pagamentos associados e não pode ser eliminado."
                              : "Eliminar cliente"}
                          </TooltipContent>
                        </Tooltip>
                      </div>
                    </div>

                    {expandedClientId === client.id && (
                      <div className="bg-white border-t p-4 space-y-3">
                        <div className="text-sm">
                          <div className="font-semibold mb-2">
                            Informações de Contacto
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <div className="flex items-center gap-1">
                              <Phone size={16} /> Telefone: {client.phone || "Por preencher"}
                            </div>
                            <div className="flex items-center gap-1 justify-center text-sm">
                              <Mail size={16} /> {client.email || "Por preencher"}
                            </div>
                            <div className="flex items-center gap-1">
                              <MapPin size={16} /> Morada: {client.address || "Por preencher"}
                            </div>
                            <div className="flex items-center gap-1 justify-center">
                              <Calendar size={16} /> Registado em:{" "}
                              {new Date(
                                client.connectionDate
                              ).toLocaleDateString("pt-PT")}
                            </div>
                          </div>
                        </div>

                        <div>
                          <div className="font-semibold mb-2">Contadores</div>
                          {client.contracts[0]?.meters &&
                          client.contracts[0].meters.length > 0 ? (
                            <div className="space-y-2">
                              {client.contracts[0].meters.map((meter) => (
                                <div
                                  key={meter.id}
                                  className="flex items-center justify-between p-2 bg-neutral-light rounded text-sm"
                                >
                                  <div>
                                    <div className="font-medium">
                                      Nº {meter.meterNumber} (Série:{" "}
                                      {meter.serialNumber})
                                    </div>
                                    <div className="text-xs">
                                      Instalado em:{" "}
                                      {new Date(
                                        meter.installationDate
                                      ).toLocaleDateString("pt-PT")}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <Badge
                                      className={
                                        meter.status === "ACTIVE"
                                          ? "bg-green-100 text-green-800"
                                          : meter.status === "REPLACED"
                                          ? "bg-blue-100 text-blue-800"
                                          : "bg-red-100 text-red-800"
                                      }
                                    >
                                      {meter.status === "ACTIVE"
                                        ? "Activo"
                                        : meter.status === "INACTIVE"
                                        ? "Inactivo"
                                        : meter.status === "REPLACED"
                                        ? "Substituído"
                                        : meter.status === "DAMAGED"
                                        ? "Danificado"
                                        : meter.status}
                                    </Badge>

                                    {meter.isCurrentMeter && (
                                      <Badge variant="outline">Actual</Badge>
                                    )}
                                    {meter.cutConfirmedAt && (
                                      <Badge className="bg-red-100 text-red-800">
                                        Corte confirmado
                                      </Badge>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className="text-sm">
                              Nenhum contador registado
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between mt-6 pt-4 border-t">
                <Button
                  variant="outline"
                  onClick={() => handlePageChange(currentPage - 1)}
                  disabled={currentPage <= 1}
                >
                  ← Anterior
                </Button>

                <div className="text-sm text-gray-600">
                  Página {currentPage} de {totalPages}
                </div>

                <Button
                  variant="outline"
                  onClick={() => handlePageChange(currentPage + 1)}
                  disabled={currentPage >= totalPages}
                >
                  Seguir →
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Editar Cliente</DialogTitle>
            <DialogDescription>
              Actualizar informações do cliente
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="edit-name">Nome Completo</Label>
                <Input
                  id="edit-name"
                  value={formData.name}
                  onChange={(e) =>
                    setFormData({ ...formData, name: e.target.value })
                  }
                />
              </div>
              <div>
                <Label htmlFor="edit-email">Email</Label>
                <Input
                  id="edit-email"
                  type="email"
                  required
                  value={formData.email}
                  onChange={(e) =>
                    setFormData({ ...formData, email: e.target.value })
                  }
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="edit-phone">Telefone</Label>
                <Input
                  id="edit-phone"
                  type="tel"
                  inputMode="tel"
                  value={formData.phone}
                  onChange={(e) =>
                    setFormData({ ...formData, phone: e.target.value })
                  }
                />
              </div>
              <div>
                <Label htmlFor="edit-address">Morada</Label>
                <Input
                  id="edit-address"
                  value={formData.address}
                  onChange={(e) =>
                    setFormData({ ...formData, address: e.target.value })
                  }
                />
              </div>
            </div>
            <Button
              onClick={handleUpdateClient}
              className="w-full cursor-pointer"
              disabled={isSubmitting}
            >
              {isSubmitting ? "A actualizar..." : "Actualizar Cliente"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
