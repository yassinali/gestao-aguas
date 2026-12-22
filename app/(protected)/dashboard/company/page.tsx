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
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AlertCircle, CheckCircle2, Plus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { isValidEmail } from "@/lib/email";
import {
  MOZAMBIQUE_PHONE_ERROR,
  MOZAMBIQUE_TAX_ID_ERROR,
  isValidMozambiquePhone,
  isValidMozambiqueTaxId,
} from "@/lib/mozambique-contact";
import { normalizeBankAccounts, normalizePaymentNumbers, type BankAccountDetails } from "@/lib/company-payment-details";

interface CompanySettings {
  id: string;
  name: string;
  taxId: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  province: string;
  minimumCharge: number;
  minimumCubicMeters: number;
  pricePerCubicMeter: number;
  enableEstimatedInvoices: boolean;
  billingDay: number;
  billingDueDay: number | null;
  billingDueNextMonth: boolean;
  estimatedInvoiceSampleSize: number;
  lateFeePercentage: number;
  cutNoticeMinOverdueDays: number;
  cutNoticeMinimumDebt: number | null;
  cutOrderDelayDays: number;
  acceptCash: boolean;
  acceptCard: boolean;
  acceptBankTransfer: boolean;
  acceptEmola: boolean;
  acceptMpesa: boolean;
  emolaNumber?: string | null;
  mpesaNumber?: string | null;
  bankName?: string;
  bankAccount?: string;
  bankCode?: string;
  bankAccounts: BankAccountDetails[];
  emolaNumbers: string[];
  mpesaNumbers: string[];
  logo?: string | null;
}

export default function CompanyPage() {
  const [settings, setSettings] = useState<CompanySettings | null>(null);
  const [originalSettings, setOriginalSettings] =
    useState<CompanySettings | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [hasChanges, setHasChanges] = useState(false);
  const [canManageMarketing, setCanManageMarketing] = useState(false);
  const [marketingOptedIn, setMarketingOptedIn] = useState(false);
  const [marketingPreferenceLoading, setMarketingPreferenceLoading] = useState(true);
  const [marketingPreferenceSaving, setMarketingPreferenceSaving] = useState(false);
  const [marketingPreferenceError, setMarketingPreferenceError] = useState("");

  useEffect(() => {
    const fetchSettings = async () => {
      try {
        const response = await fetch("/api/admin/company");
        if (!response.ok) {
          throw new Error(`HTTP error! status: ${response.status}`);
        }
        const text = await response.text();
        const data = JSON.parse(text);
        const companySettings = {
          ...data.company,
          cutNoticeMinOverdueDays:
            data.company.cutNoticeMinOverdueDays ?? 60,
          cutNoticeMinimumDebt:
            data.company.cutNoticeMinimumDebt === null ||
            data.company.cutNoticeMinimumDebt === undefined
              ? null
              : Number(data.company.cutNoticeMinimumDebt),
          cutOrderDelayDays: data.company.cutOrderDelayDays ?? 30,
          bankAccounts: normalizeBankAccounts(
            data.company.bankAccounts?.length
              ? data.company.bankAccounts
              : data.company.bankName || data.company.bankAccount || data.company.bankCode
                ? [{ bankName: data.company.bankName, bankAccount: data.company.bankAccount, bankCode: data.company.bankCode }]
                : [],
          ),
          emolaNumbers: normalizePaymentNumbers(data.company.emolaNumbers, data.company.emolaNumber),
          mpesaNumbers: normalizePaymentNumbers(data.company.mpesaNumbers, data.company.mpesaNumber),
        };
        setSettings(companySettings);
        setOriginalSettings(companySettings);
      } catch (error) {
        toast("Falha ao carregar definições da empresa");
      } finally {
        setIsLoading(false);
      }
    };

    fetchSettings();
  }, []);

  useEffect(() => {
    let active = true;

    async function fetchMarketingPreference() {
      try {
        const response = await fetch("/api/admin/marketing-preference", {
          cache: "no-store",
        });
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.error || "Não foi possível carregar a preferência de marketing.");
        }
        if (active) {
          setCanManageMarketing(data.canManage === true);
          setMarketingOptedIn(data.optedIn === true);
        }
      } catch (error) {
        if (active) {
          setMarketingPreferenceError(
            error instanceof Error
              ? error.message
              : "Não foi possível carregar a preferência de marketing.",
          );
        }
      } finally {
        if (active) setMarketingPreferenceLoading(false);
      }
    }

    fetchMarketingPreference();
    return () => {
      active = false;
    };
  }, []);

  async function updateMarketingPreference(optedIn: boolean) {
    setMarketingPreferenceSaving(true);
    setMarketingPreferenceError("");
    try {
      const response = await fetch("/api/admin/marketing-preference", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ optedIn }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Não foi possível guardar a preferência.");
      }
      setMarketingOptedIn(data.optedIn === true);
      toast(
        data.optedIn
          ? "Consentimento para e-mails de marketing guardado."
          : "A subscrição de e-mails de marketing foi cancelada.",
      );
    } catch (error) {
      setMarketingPreferenceError(
        error instanceof Error
          ? error.message
          : "Não foi possível guardar a preferência.",
      );
    } finally {
      setMarketingPreferenceSaving(false);
    }
  }

  const handleSettingsChange = (newSettings: CompanySettings) => {
    setSettings(newSettings);
    setHasChanges(
      JSON.stringify(newSettings) !== JSON.stringify(originalSettings)
    );
  };

  const handleLogoUpload = (file?: File) => {
    if (!settings || !file) return;
    if (file.size > 1024 * 1024) {
      toast.error("O logótipo deve ter no máximo 1 MB.");
      return;
    }
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      toast.error("Use um ficheiro PNG, JPG ou WebP.");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        toast.error("Não foi possível ler o ficheiro do logótipo.");
        return;
      }
      handleSettingsChange({ ...settings, logo: reader.result });
    };
    reader.onerror = () => {
      toast.error("Não foi possível ler o ficheiro do logótipo.");
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async () => {
    if (!settings) return;

    if (
      !settings.name ||
      !settings.taxId ||
      !settings.email ||
      !settings.phone
    ) {
      toast("Preencha todos os campos obrigatórios");
      return;
    }
    if (!isValidEmail(settings.email)) {
      toast("Introduza um endereço de e-mail válido");
      return;
    }
    const taxIdUnchanged = originalSettings?.taxId === settings.taxId;
    if (!isValidMozambiqueTaxId(settings.taxId) && !taxIdUnchanged) {
      toast(MOZAMBIQUE_TAX_ID_ERROR);
      return;
    }
    const phoneUnchanged = originalSettings?.phone === settings.phone;
    if (!isValidMozambiquePhone(settings.phone) && !phoneUnchanged) {
      toast(MOZAMBIQUE_PHONE_ERROR);
      return;
    }

    const bankAccounts = settings.bankAccounts
      .map((account) => ({
        bankName: account.bankName.trim(),
        bankAccount: account.bankAccount.trim(),
        bankCode: account.bankCode.trim(),
      }))
      .filter((account) => account.bankName || account.bankAccount || account.bankCode);
    if (
      settings.acceptBankTransfer &&
      (bankAccounts.length === 0 ||
        bankAccounts.some((account) => !account.bankName || !account.bankAccount))
    ) {
      toast(
        "Indique o nome do banco e número de conta para cada transferência bancária."
      );
      return;
    }
    const emolaNumbers = settings.emolaNumbers.map((number) => number.trim()).filter(Boolean);
    if (settings.acceptEmola && emolaNumbers.length === 0) {
      toast.error("Indique o número de telefone para pagamentos por e-Mola.");
      return;
    }
    const mpesaNumbers = settings.mpesaNumbers.map((number) => number.trim()).filter(Boolean);
    if (settings.acceptMpesa && mpesaNumbers.length === 0) {
      toast.error("Indique o número de telefone para pagamentos por M-Pesa.");
      return;
    }
    if (
      settings.billingDueDay !== null &&
      (settings.billingDueDay < 1 ||
        settings.billingDueDay > 28 ||
        settings.billingDueDay === settings.billingDay)
    ) {
      toast.error("A data limite deve ser um dia entre 1 e 28, diferente do início.");
      return;
    }
    if (
      !Number.isInteger(settings.cutNoticeMinOverdueDays) ||
      settings.cutNoticeMinOverdueDays < 1 ||
      settings.cutNoticeMinOverdueDays > 365 ||
      !Number.isInteger(settings.cutOrderDelayDays) ||
      settings.cutOrderDelayDays < 1 ||
      settings.cutOrderDelayDays > 365 ||
      (settings.cutNoticeMinimumDebt !== null &&
        (!Number.isFinite(settings.cutNoticeMinimumDebt) ||
          settings.cutNoticeMinimumDebt < 0))
    ) {
      toast.error("Verifique os critérios de avisos e ordens de corte.");
      return;
    }

    setIsSaving(true);
    const settingsToSave = {
      ...settings,
      bankAccounts,
      emolaNumbers,
      mpesaNumbers,
    };
    try {
      const response = await fetch("/api/admin/company", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settingsToSave),
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Falha ao guardar definições");
      }

      if (data.contactOnly && originalSettings) {
        const correctedSettings = {
          ...originalSettings,
          taxId: settings.taxId,
          phone: settings.phone,
        };
        setSettings(correctedSettings);
        setOriginalSettings(correctedSettings);
        setHasChanges(false);
        toast("NUIT e telefone corrigidos. Outras alterações requerem um plano activo.");
      } else {
        setSettings(settingsToSave);
        setOriginalSettings(settingsToSave);
        setHasChanges(false);
        toast("Definições da empresa guardadas com sucesso");
      }
      window.dispatchEvent(new Event("company-contact-updated"));
    } catch (error) {
      console.error("Falha ao guardar definições da empresa:", error);
      toast(
        error instanceof Error
          ? error.message
          : "Falha ao guardar definições da empresa"
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleReset = () => {
    if (originalSettings) {
      setSettings(originalSettings);
      setHasChanges(false);
      toast("Alterações descartadas");
    }
  };

  if (isLoading) {
    return (
      <div className="p-8 text-neutral-medium">A carregar definições...</div>
    );
  }

  if (!settings) {
    return (
      <div className="p-8 text-neutral-dark">
        Falha ao carregar definições da empresa
      </div>
    );
  }

  const exampleConsumption = 15;
  const calculatedCharge =
    Number(settings.minimumCharge) +
    (exampleConsumption > settings.minimumCubicMeters
      ? (exampleConsumption - Number(settings.minimumCubicMeters)) *
        Number(settings.pricePerCubicMeter)
      : 0);

  const acceptedMethods = [
    settings.acceptCash && "Dinheiro",
    settings.acceptCard && "Cartão",
    settings.acceptBankTransfer && "Transferência Bancária",
    settings.acceptEmola &&
      `E-Mola${settings.emolaNumbers.length ? ` (${settings.emolaNumbers.join(", ")})` : ""}`,
    settings.acceptMpesa &&
      `M-Pesa${settings.mpesaNumbers.length ? ` (${settings.mpesaNumbers.join(", ")})` : ""}`,
  ].filter(Boolean);

  return (
    <div className="p-8 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-neutral-dark">
            Definições da Empresa
          </h1>
          <p className="text-neutral-medium mt-2">
            Gerir informação da empresa, preços e métodos de pagamento
          </p>
        </div>
        {hasChanges && (
          <div className="flex items-center gap-2 px-3 py-1 bg-yellow-50 text-yellow-700 text-sm rounded-lg">
            <AlertCircle className="w-4 h-4" />
            Alterações por guardar
          </div>
        )}
      </div>

      <Tabs defaultValue="general" className="w-full">
        <TabsList className="grid h-auto w-full grid-cols-2 gap-1 md:grid-cols-5">
          <TabsTrigger
            value="general"
            className="h-auto min-h-8 whitespace-normal px-1 text-xs leading-tight sm:text-sm"
          >
            Geral
          </TabsTrigger>
          <TabsTrigger
            value="pricing"
            className="h-auto min-h-8 whitespace-normal px-1 text-xs leading-tight sm:text-sm"
          >
            Preços
          </TabsTrigger>
          <TabsTrigger
            value="billing"
            className="h-auto min-h-8 whitespace-normal px-1 text-xs leading-tight sm:text-sm"
          >
            Faturação
          </TabsTrigger>
          <TabsTrigger
            value="payments"
            className="h-auto min-h-8 whitespace-normal px-1 text-xs leading-tight sm:text-sm"
          >
            Pagamentos
          </TabsTrigger>
          <TabsTrigger
            value="preview"
            className="h-auto min-h-8 whitespace-normal px-1 text-xs leading-tight sm:text-sm"
          >
            Pré-visualização
          </TabsTrigger>
        </TabsList>

        <TabsContent value="general" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Informação da Empresa</CardTitle>
              <CardDescription>Detalhes básicos da empresa</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="name">Nome da Empresa *</Label>
                  <Input
                    id="name"
                    value={settings.name}
                    onChange={(e) =>
                      handleSettingsChange({
                        ...settings,
                        name: e.target.value,
                      })
                    }
                    placeholder="AquaFlow Ltd"
                    disabled
                  />
                </div>
                <div>
                  <Label htmlFor="taxId">Nuit *</Label>
                  <Input
                    id="taxId"
                    value={settings.taxId}
                    onChange={(e) =>
                      handleSettingsChange({
                        ...settings,
                        taxId: e.target.value,
                      })
                    }
                    placeholder="401337881"
                    inputMode="numeric"
                    maxLength={9}
                    aria-invalid={!isValidMozambiqueTaxId(settings.taxId)}
                    aria-describedby={
                      !isValidMozambiqueTaxId(settings.taxId)
                        ? "taxId-error"
                        : undefined
                    }
                     disabled
                  />
                  {!isValidMozambiqueTaxId(settings.taxId) && (
                    <p id="taxId-error" className="mt-1 text-sm text-red-700">
                      {MOZAMBIQUE_TAX_ID_ERROR}
                    </p>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="email">Email *</Label>
                  <Input
                    id="email"
                    type="email"
                    required
                    value={settings.email}
                    onChange={(e) =>
                      handleSettingsChange({
                        ...settings,
                        email: e.target.value,
                      })
                    }
                    placeholder="info@aquaflow.com"
                    disabled
                  />
                </div>
                <div>
                  <Label htmlFor="phone">Telefone *</Label>
                  <Input
                    id="phone"
                    type="tel"
                    inputMode="tel"
                    value={settings.phone}
                    onChange={(e) =>
                      handleSettingsChange({
                        ...settings,
                        phone: e.target.value,
                      })
                    }
                    placeholder="+258 84 176 5234"
                    disabled
                    aria-invalid={!isValidMozambiquePhone(settings.phone)}
                    aria-describedby={
                      !isValidMozambiquePhone(settings.phone)
                        ? "phone-error"
                        : undefined
                    }
                  />
                  {!isValidMozambiquePhone(settings.phone) && (
                    <p id="phone-error" className="mt-1 text-sm text-red-700">
                      {MOZAMBIQUE_PHONE_ERROR}
                    </p>
                  )}
                </div>
              </div>
              <div>
                <Label htmlFor="address">Morada *</Label>
                <Input
                  id="address"
                  value={settings.address}
                  onChange={(e) =>
                    handleSettingsChange({
                      ...settings,
                      address: e.target.value,
                    })
                  }
                  placeholder="123 Rua da Água"
                  disabled
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="city">Cidade *</Label>
                  <Input
                    id="city"
                    value={settings.city}
                    onChange={(e) =>
                      handleSettingsChange({
                        ...settings,
                        city: e.target.value,
                      })
                    }
                    placeholder="Maputo"
                    disabled
                  />
                </div>
                <div>
                  <Label htmlFor="province">Província *</Label>
                  <Input
                    id="province"
                    value={settings.province}
                    onChange={(e) =>
                      handleSettingsChange({
                        ...settings,
                        province: e.target.value,
                      })
                    }
                    placeholder="Maputo"
                    disabled
                  />
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Logótipo das facturas</CardTitle>
              <CardDescription>
                Carregue uma imagem PNG, JPG ou WebP até 1 MB. O logótipo será
                guardado nas definições e apresentado nas facturas.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap items-center gap-4">
                {settings.logo ? (
                  <img
                    src={settings.logo}
                    alt={`Logótipo de ${settings.name}`}
                    className="max-h-24 max-w-48 rounded border bg-white p-2 object-contain"
                  />
                ) : (
                  <div className="flex h-24 w-48 items-center justify-center rounded border border-dashed text-sm text-neutral-medium">
                    Sem logótipo
                  </div>
                )}
                <div className="space-y-2">
                  <Label htmlFor="company-logo">Escolher imagem</Label>
                  <Input
                    id="company-logo"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = "";
                      handleLogoUpload(file);
                    }}
                  />
                  {settings.logo && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        handleSettingsChange({ ...settings, logo: null })
                      }
                    >
                      Remover logótipo
                    </Button>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
          {(canManageMarketing || marketingPreferenceError) && (
            <Card>
              <CardHeader>
                <CardTitle>Comunicações de marketing</CardTitle>
                <CardDescription>
                  Escolha se pretende receber novidades e campanhas da AquaFlow no seu e-mail de administrador.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {marketingPreferenceError && (
                  <p role="alert" className="text-sm text-red-700">
                    {marketingPreferenceError}
                  </p>
                )}
                {canManageMarketing && (
                  <div className="flex items-start gap-3">
                    <Checkbox
                      id="marketing-email-opt-in"
                      checked={marketingOptedIn}
                      disabled={marketingPreferenceLoading || marketingPreferenceSaving}
                      onCheckedChange={(checked) => updateMarketingPreference(checked === true)}
                    />
                    <div className="space-y-1">
                      <Label htmlFor="marketing-email-opt-in" className="cursor-pointer font-medium">
                        Quero receber e-mails de marketing da AquaFlow
                      </Label>
                      <p className="text-xs text-neutral-medium">
                        Pode cancelar a subscrição a qualquer momento. Mensagens necessárias sobre a sua conta não são afectadas.
                      </p>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="pricing" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Configuração de Preços</CardTitle>
              <CardDescription>
                Definir preços da água e encargos mínimos
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="minCharge">Encargo Mínimo (MT) *</Label>
                  <Input
                    id="minCharge"
                    type="number"
                    step="0.01"
                    min="0"
                    value={settings.minimumCharge}
                    onChange={(e) =>
                      handleSettingsChange({
                        ...settings,
                        minimumCharge: Number.parseFloat(e.target.value) || 0,
                      })
                    }
                    placeholder="300"
                  />
                  <p className="text-xs text-neutral-medium mt-1">
                    Cobrado para consumo abaixo do mínimo
                  </p>
                </div>
                <div>
                  <Label htmlFor="minCubic">Consumo Mínimo (m³) *</Label>
                  <Input
                    id="minCubic"
                    type="number"
                    min="0"
                    value={settings.minimumCubicMeters}
                    onChange={(e) =>
                      handleSettingsChange({
                        ...settings,
                        minimumCubicMeters:
                          Number.parseInt(e.target.value) || 0,
                      })
                    }
                    placeholder="5"
                  />
                  <p className="text-xs text-neutral-medium mt-1">
                    Limite para aplicar encargo mínimo
                  </p>
                </div>
              </div>
              <div>
                <Label htmlFor="pricePerM3">Preço por m³ (MT) *</Label>
                <Input
                  id="pricePerM3"
                  type="number"
                  step="0.01"
                  min="0"
                  value={settings.pricePerCubicMeter}
                  onChange={(e) =>
                    handleSettingsChange({
                      ...settings,
                      pricePerCubicMeter:
                        Number.parseFloat(e.target.value) || 0,
                    })
                  }
                  placeholder="100"
                />
                <p className="text-xs text-neutral-medium mt-1">
                  Cobrado para consumo acima do mínimo
                </p>
              </div>

              <Alert className="bg-blue-50 border-blue-200">
                <AlertCircle className="h-4 w-4 text-blue-600" />
                <AlertDescription className="text-blue-800 text-sm">
                  <strong>Lógica de Preços:</strong> Se consumo ≤{" "}
                  {settings.minimumCubicMeters}m³, cobrar{" "}
                  {settings.minimumCharge}MT. Caso contrário, cobrar{" "}
                  {settings.minimumCharge}MT + ({"{consumo}"} -{" "}
                  {settings.minimumCubicMeters}) × {settings.pricePerCubicMeter}
                  MT
                </AlertDescription>
              </Alert>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="billing" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Faturação automática e multas</CardTitle>
              <CardDescription>
                Configure estimativas mensais para contadores sem leitura e a
                multa aplicada após o vencimento.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex items-start gap-3">
                <Checkbox
                  id="enableEstimatedInvoices"
                  checked={settings.enableEstimatedInvoices}
                  onCheckedChange={(checked) =>
                    handleSettingsChange({
                      ...settings,
                      enableEstimatedInvoices: checked === true,
                    })
                  }
                />
                <div className="space-y-1">
                  <Label
                    htmlFor="enableEstimatedInvoices"
                    className="cursor-pointer font-medium"
                  >
                    Emitir faturas estimadas automaticamente
                  </Label>
                  <p className="text-xs text-neutral-medium">
                    No dia definido, emite uma fatura quando não houve leitura
                    nem outra fatura no período.
                  </p>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="billingDay">
                    Dia mensal de início da cobrança
                  </Label>
                  <Input
                    id="billingDay"
                    type="number"
                    min="1"
                    max="28"
                    step="1"
                    value={settings.billingDay}
                    onChange={(event) => {
                      const billingDay =
                        Number.parseInt(event.target.value, 10) || 1
                      handleSettingsChange({
                        ...settings,
                        billingDay,
                        billingDueNextMonth:
                          settings.billingDueDay !== null &&
                          settings.billingDueDay > billingDay
                            ? settings.billingDueNextMonth
                            : false,
                      })
                    }}
                  />
                  <p className="mt-1 text-xs text-neutral-medium">
                    As cobranças começam todos os meses neste dia (1 a 28).
                  </p>
                </div>

                <div>
                  <Label htmlFor="billingDueDay">
                    Data limite mensal (dia)
                  </Label>
                  <Input
                    id="billingDueDay"
                    type="number"
                    min="1"
                    max="28"
                    step="1"
                    value={settings.billingDueDay ?? ""}
                    onChange={(event) => {
                      const value = event.target.value
                      const billingDueDay = value
                        ? Number.parseInt(value, 10)
                        : null
                      handleSettingsChange({
                        ...settings,
                        billingDueDay,
                        billingDueNextMonth:
                          billingDueDay !== null &&
                          billingDueDay > settings.billingDay
                            ? settings.billingDueNextMonth
                            : false,
                      })
                    }}
                  />
                  <p className="mt-1 text-xs text-neutral-medium">
                    {settings.billingDueDay === null
                      ? "Sem data definida, mantém-se o prazo actual de 15 dias."
                      : settings.billingDueDay < settings.billingDay
                        ? "Como o dia limite é menor, será no mês seguinte."
                        : settings.billingDueDay === settings.billingDay
                          ? "Escolha um dia diferente do início da cobrança."
                          : "Escolha se o limite é neste mês ou no seguinte."}
                  </p>
                  <p className="mt-1 text-xs text-neutral-medium">
                    A multa começa a ser aplicada automaticamente no dia
                    seguinte ao fim do prazo de pagamento.
                  </p>
                  {settings.billingDueDay !== null &&
                    settings.billingDueDay > settings.billingDay && (
                      <div className="mt-3 flex items-start gap-3">
                        <Checkbox
                          id="billingDueNextMonth"
                          checked={settings.billingDueNextMonth}
                          onCheckedChange={(checked) =>
                            handleSettingsChange({
                              ...settings,
                              billingDueNextMonth: checked === true,
                            })
                          }
                        />
                        <Label
                          htmlFor="billingDueNextMonth"
                          className="cursor-pointer text-sm font-normal"
                        >
                          A data limite é no mês seguinte
                        </Label>
                      </div>
                    )}
                </div>

                <div>
                  <Label htmlFor="estimatedInvoiceSampleSize">
                    Faturas reais usadas na estimativa
                  </Label>
                  <Input
                    id="estimatedInvoiceSampleSize"
                    type="number"
                    min="3"
                    max="4"
                    step="1"
                    value={settings.estimatedInvoiceSampleSize}
                    onChange={(event) =>
                      handleSettingsChange({
                        ...settings,
                        estimatedInvoiceSampleSize:
                          Number.parseInt(event.target.value, 10) || 3,
                      })
                    }
                  />
                  <p className="mt-1 text-xs text-neutral-medium">
                    Média das últimas 3 ou 4 faturas com leitura.
                  </p>
                </div>
              </div>

              <div className="max-w-sm">
                <Label htmlFor="lateFeePercentage">
                  Multa após o vencimento (%)
                </Label>
                <Input
                  id="lateFeePercentage"
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  value={settings.lateFeePercentage}
                  onChange={(event) =>
                    handleSettingsChange({
                      ...settings,
                      lateFeePercentage:
                        Number.parseFloat(event.target.value) || 0,
                    })
                  }
                />
                <p className="mt-1 text-xs text-neutral-medium">
                  Aplicada uma única vez ao saldo em aberto depois da data de
                  vencimento. Use 0 para desativar.
                </p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Avisos de pagamento e ordens de corte</CardTitle>
              <CardDescription>
                Os avisos contam a partir da próxima emissão mensal após o
                vencimento. A ordem de corte só é criada se a dívida, incluindo
                multas, continuar por pagar após a entrega do aviso.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="cutNoticeMinOverdueDays">
                  Dias após a próxima factura mensal para emitir o aviso
                </Label>
                <Input
                  id="cutNoticeMinOverdueDays"
                  type="number"
                  min="1"
                  max="365"
                  step="1"
                  value={settings.cutNoticeMinOverdueDays}
                  onChange={(event) =>
                    handleSettingsChange({
                      ...settings,
                      cutNoticeMinOverdueDays:
                        Number.parseInt(event.target.value, 10) || 1,
                    })
                  }
                />
                <p className="mt-1 text-xs text-neutral-medium">
                  Conta a partir da data mensal seguinte ao vencimento. Padrão:
                  60 dias.
                </p>
              </div>
              <div>
                <Label htmlFor="cutOrderDelayDays">
                  Dias após a entrega do aviso para emitir a ordem de corte
                </Label>
                <Input
                  id="cutOrderDelayDays"
                  type="number"
                  min="1"
                  max="365"
                  step="1"
                  value={settings.cutOrderDelayDays}
                  onChange={(event) =>
                    handleSettingsChange({
                      ...settings,
                      cutOrderDelayDays:
                        Number.parseInt(event.target.value, 10) || 1,
                    })
                  }
                />
                <p className="mt-1 text-xs text-neutral-medium">
                  Por padrão, a ordem é emitida 30 dias após a entrega do aviso.
                </p>
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor="cutNoticeMinimumDebt">
                  Dívida mínima para emitir avisos (MT, opcional)
                </Label>
                <Input
                  id="cutNoticeMinimumDebt"
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="Sem limite mínimo"
                  value={settings.cutNoticeMinimumDebt ?? ""}
                  onChange={(event) =>
                    handleSettingsChange({
                      ...settings,
                      cutNoticeMinimumDebt:
                        event.target.value === ""
                          ? null
                          : Number.parseFloat(event.target.value),
                    })
                  }
                />
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="payments" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Métodos de Pagamento</CardTitle>
              <CardDescription>
                Configurar métodos de pagamento aceites para clientes
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <Checkbox
                    id="cash"
                    checked={settings.acceptCash}
                    onCheckedChange={(checked) =>
                      handleSettingsChange({
                        ...settings,
                        acceptCash: checked as boolean,
                      })
                    }
                  />
                  <div>
                    <Label
                      htmlFor="cash"
                      className="font-medium cursor-pointer"
                    >
                      Dinheiro
                    </Label>
                    <p className="text-xs text-neutral-medium">
                      Aceitar pagamentos em dinheiro no balcão
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <Checkbox
                    id="card"
                    checked={settings.acceptCard}
                    onCheckedChange={(checked) =>
                      handleSettingsChange({
                        ...settings,
                        acceptCard: checked as boolean,
                      })
                    }
                  />
                  <div>
                    <Label
                      htmlFor="card"
                      className="font-medium cursor-pointer"
                    >
                      Cartão
                    </Label>
                    <p className="text-xs text-neutral-medium">
                      Aceitar cartões de crédito e débito
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <Checkbox
                    id="bank"
                    checked={settings.acceptBankTransfer}
                    onCheckedChange={(checked) =>
                      handleSettingsChange({
                        ...settings,
                        acceptBankTransfer: checked as boolean,
                      })
                    }
                  />
                  <div>
                    <Label
                      htmlFor="bank"
                      className="font-medium cursor-pointer"
                    >
                      Transferência Bancária
                    </Label>
                    <p className="text-xs text-neutral-medium">
                      Aceitar transferências bancárias diretas
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <Checkbox
                    id="emola"
                    checked={settings.acceptEmola}
                    onCheckedChange={(checked) =>
                      handleSettingsChange({
                        ...settings,
                        acceptEmola: checked as boolean,
                      })
                    }
                  />
                  <div>
                    <Label
                      htmlFor="emola"
                      className="font-medium cursor-pointer"
                    >
                      E-Mola
                    </Label>
                    <p className="text-xs text-neutral-medium">
                      Aceitar carteira móvel E-Mola
                    </p>
                  </div>
                </div>
                {settings.acceptEmola && (
                  <div className="space-y-3 pl-9">
                    <div className="flex items-center justify-between">
                      <Label>Números e-Mola *</Label>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => handleSettingsChange({
                          ...settings,
                          emolaNumbers: [...settings.emolaNumbers, ""],
                        })}
                      >
                        <Plus className="mr-1 h-4 w-4" /> Adicionar número
                      </Button>
                    </div>
                    {settings.emolaNumbers.map((number, index) => (
                      <div key={`emola-${index}`} className="flex gap-2">
                        <Input
                          id={`emolaNumber-${index}`}
                          aria-label={`Número e-Mola ${index + 1}`}
                          type="tel"
                          inputMode="tel"
                          value={number}
                          onChange={(event) =>
                            handleSettingsChange({
                              ...settings,
                              emolaNumbers: settings.emolaNumbers.map((item, itemIndex) =>
                                itemIndex === index ? event.target.value : item,
                              ),
                            })
                          }
                          placeholder="+258 84 123 4567"
                        />
                        <Button
                          type="button"
                          size="icon"
                          variant="outline"
                          aria-label={`Remover número e-Mola ${index + 1}`}
                          onClick={() => handleSettingsChange({
                            ...settings,
                            emolaNumbers: settings.emolaNumbers.filter((_, itemIndex) => itemIndex !== index),
                          })}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
                <div className="flex items-center gap-3">
                  <Checkbox
                    id="mpesa"
                    checked={settings.acceptMpesa}
                    onCheckedChange={(checked) =>
                      handleSettingsChange({
                        ...settings,
                        acceptMpesa: checked as boolean,
                      })
                    }
                  />
                  <div>
                    <Label
                      htmlFor="mpesa"
                      className="font-medium cursor-pointer"
                    >
                      M-Pesa
                    </Label>
                    <p className="text-xs text-neutral-medium">
                      Aceitar M-Pesa
                    </p>
                  </div>
                </div>
                {settings.acceptMpesa && (
                  <div className="space-y-3 pl-9">
                    <div className="flex items-center justify-between">
                      <Label>Números M-Pesa *</Label>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => handleSettingsChange({
                          ...settings,
                          mpesaNumbers: [...settings.mpesaNumbers, ""],
                        })}
                      >
                        <Plus className="mr-1 h-4 w-4" /> Adicionar número
                      </Button>
                    </div>
                    {settings.mpesaNumbers.map((number, index) => (
                      <div key={`mpesa-${index}`} className="flex gap-2">
                        <Input
                          id={`mpesaNumber-${index}`}
                          aria-label={`Número M-Pesa ${index + 1}`}
                          type="tel"
                          inputMode="tel"
                          value={number}
                          onChange={(event) =>
                            handleSettingsChange({
                              ...settings,
                              mpesaNumbers: settings.mpesaNumbers.map((item, itemIndex) =>
                                itemIndex === index ? event.target.value : item,
                              ),
                            })
                          }
                          placeholder="+258 84 123 4567"
                        />
                        <Button
                          type="button"
                          size="icon"
                          variant="outline"
                          aria-label={`Remover número M-Pesa ${index + 1}`}
                          onClick={() => handleSettingsChange({
                            ...settings,
                            mpesaNumbers: settings.mpesaNumbers.filter((_, itemIndex) => itemIndex !== index),
                          })}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {settings.acceptBankTransfer && (
                <div className="pt-4 border-t space-y-4">
                  <h3 className="font-semibold text-neutral-dark">
                    Detalhes para Transferência Bancária
                  </h3>
                  <Alert className="bg-amber-50 border-amber-200">
                    <AlertCircle className="h-4 w-4 text-amber-600" />
                    <AlertDescription className="text-amber-800 text-sm">
                      Estes detalhes serão apresentados aos clientes para
                      transferências bancárias
                    </AlertDescription>
                  </Alert>
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-medium">Contas bancárias</h4>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleSettingsChange({
                        ...settings,
                        bankAccounts: [...settings.bankAccounts, { bankName: "", bankAccount: "", bankCode: "" }],
                      })}
                    >
                      <Plus className="mr-1 h-4 w-4" /> Adicionar banco
                    </Button>
                  </div>
                  {settings.bankAccounts.map((account, index) => (
                    <div key={`bank-${index}`} className="space-y-3 rounded-lg border p-4">
                      <div className="flex items-center justify-between">
                        <h4 className="text-sm font-medium">Banco {index + 1}</h4>
                        <Button
                          type="button"
                          size="icon"
                          variant="outline"
                          aria-label={`Remover banco ${index + 1}`}
                          onClick={() => handleSettingsChange({
                            ...settings,
                            bankAccounts: settings.bankAccounts.filter((_, itemIndex) => itemIndex !== index),
                          })}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                      <div>
                        <Label htmlFor={`bankName-${index}`}>Nome do Banco *</Label>
                        <Input
                          id={`bankName-${index}`}
                          value={account.bankName}
                          onChange={(event) =>
                            handleSettingsChange({
                              ...settings,
                              bankAccounts: settings.bankAccounts.map((item, itemIndex) =>
                                itemIndex === index ? { ...item, bankName: event.target.value } : item,
                              ),
                            })
                          }
                          placeholder="Banco ABC"
                        />
                      </div>
                      <div>
                        <Label htmlFor={`bankAccount-${index}`}>Número de Conta *</Label>
                        <Input
                          id={`bankAccount-${index}`}
                          value={account.bankAccount}
                          onChange={(event) =>
                            handleSettingsChange({
                              ...settings,
                              bankAccounts: settings.bankAccounts.map((item, itemIndex) =>
                                itemIndex === index ? { ...item, bankAccount: event.target.value } : item,
                              ),
                            })
                          }
                          placeholder="123456789"
                        />
                      </div>
                      <div>
                        <Label htmlFor={`bankCode-${index}`}>Código do Banco</Label>
                        <Input
                          id={`bankCode-${index}`}
                          value={account.bankCode}
                          onChange={(event) =>
                            handleSettingsChange({
                              ...settings,
                              bankAccounts: settings.bankAccounts.map((item, itemIndex) =>
                                itemIndex === index ? { ...item, bankCode: event.target.value } : item,
                              ),
                            })
                          }
                          placeholder="ABCMZ22"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="preview" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Pré-visualização</CardTitle>
              <CardDescription>
                Reveja as definições e preços da empresa
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid grid-cols-2 gap-4">
                <div className="p-4 bg-neutral-light rounded-lg">
                  <p className="text-xs font-semibold text-neutral-medium uppercase">
                    Nome da Empresa
                  </p>
                  <p className="text-lg font-bold text-neutral-dark">
                    {settings.name}
                  </p>
                </div>
                <div className="p-4 bg-neutral-light rounded-lg">
                  <p className="text-xs font-semibold text-neutral-medium uppercase">
                    Nuit
                  </p>
                  <p className="text-lg font-bold text-neutral-dark">
                    {settings.taxId}
                  </p>
                </div>
              </div>

              <div className="p-4 bg-neutral-light rounded-lg">
                <p className="text-xs font-semibold text-neutral-medium uppercase">
                  Contacto
                </p>
                <p className="text-sm">{settings.email}</p>
                <p className="text-sm">{settings.phone}</p>
                <p className="text-sm">
                  {settings.address}, {settings.city}
                </p>
              </div>

              <div className="border-t pt-6">
                <h3 className="font-semibold text-neutral-dark mb-4">
                  Exemplo de Preço
                </h3>
                <div className="space-y-3">
                  <p className="text-sm text-neutral-medium">
                    Para um consumo de <strong>{exampleConsumption}m³</strong>:
                  </p>
                  <div className="bg-blue-50 p-4 rounded-lg space-y-2">
                    <div className="flex justify-between">
                      <span>Encargo Base:</span>
                      <span className="font-semibold">
                        {settings.minimumCharge}MT
                      </span>
                    </div>
                    {exampleConsumption > settings.minimumCubicMeters && (
                      <div className="flex justify-between">
                        <span>
                          Adicional (
                          {exampleConsumption -
                            Number(settings.minimumCubicMeters)}
                          m³ × {Number(settings.pricePerCubicMeter)}MT):
                        </span>
                        <span className="font-semibold">
                          {(
                            (exampleConsumption -
                              Number(settings.minimumCubicMeters)) *
                            Number(settings.pricePerCubicMeter)
                          ).toFixed(2)}
                          MT
                        </span>
                      </div>
                    )}

                    <div className="border-t border-blue-200 pt-2 flex justify-between font-bold text-lg">
                      <span>Total:</span>
                      <span className="text-primary">
                        {(Number(calculatedCharge) || 0).toFixed(2)}MT
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="border-t pt-6">
                <h3 className="font-semibold text-neutral-dark mb-4">
                  Métodos de Pagamento Aceites
                </h3>
                {acceptedMethods.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {acceptedMethods.map((method, index) => (
                      <div
                        key={index}
                        className="flex items-center gap-2 px-3 py-1 bg-green-100 text-green-800 rounded-full text-sm"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        {method}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-neutral-medium text-sm">
                    Nenhum método de pagamento seleccionado
                  </p>
                )}
              </div>

              {settings.acceptBankTransfer && settings.bankAccounts.length > 0 && (
                <div className="border-t pt-6">
                  <h3 className="font-semibold text-neutral-dark mb-4">
                    Detalhes Bancários
                  </h3>
                  <div className="space-y-3">
                    {settings.bankAccounts.map((account, index) => (
                      <div key={`preview-bank-${index}`} className="bg-neutral-light p-4 rounded-lg space-y-2 text-sm">
                        <p><strong>Banco:</strong> {account.bankName}</p>
                        <p><strong>Conta:</strong> {account.bankAccount}</p>
                        {account.bankCode && (
                      <p>
                        <strong>Código:</strong> {account.bankCode}
                      </p>
                    )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <div className="flex gap-3 justify-end pt-4">
        {hasChanges && (
          <Button
            variant="outline"
            onClick={handleReset}
            disabled={isSaving}
            className="cursor-pointer bg-transparent"
          >
            Descartar Alterações
          </Button>
        )}
        <Button
          onClick={handleSave}
          disabled={isSaving}
          className="gap-2 cursor-pointer"
        >
          <Save className="w-4 h-4" />
          {isSaving ? "A Guardar..." : "Guardar Definições"}
        </Button>
      </div>
    </div>
  );
}
