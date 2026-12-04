"use client";

import { useEffect, useState, type FormEvent } from "react";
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
  MOZAMBIQUE_PHONE_ERROR,
  MOZAMBIQUE_TAX_ID_ERROR,
  isValidMozambiquePhone,
  isValidMozambiqueTaxId,
} from "@/lib/mozambique-contact";
import { isValidEmail } from "@/lib/email";

type StringField =
  | "name"
  | "taxId"
  | "email"
  | "phone"
  | "address"
  | "city"
  | "province"
  | "referralCode"
  | "minimumCharge"
  | "minimumCubicMeters"
  | "pricePerCubicMeter"
  | "enableEstimatedInvoices"
  | "billingDay"
  | "estimatedInvoiceSampleSize"
  | "lateFeePercentage"
  | "bankName"
  | "bankAccount"
  | "bankCode";

type PaymentField =
  | "acceptCash"
  | "acceptCard"
  | "acceptBankTransfer"
  | "acceptEmola"
  | "acceptMpesa";

type OnboardingValues = Record<StringField, string> &
  Record<PaymentField, boolean>;

const initialValues: OnboardingValues = {
  name: "",
  taxId: "",
  email: "",
  phone: "",
  address: "",
  city: "",
  province: "",
  referralCode: "",
  minimumCharge: "",
  minimumCubicMeters: "",
  pricePerCubicMeter: "",
  enableEstimatedInvoices: "",
  billingDay: "",
  estimatedInvoiceSampleSize: "",
  lateFeePercentage: "",
  acceptCash: false,
  acceptCard: false,
  acceptBankTransfer: false,
  acceptEmola: false,
  acceptMpesa: false,
  bankName: "",
  bankAccount: "",
  bankCode: "",
};

const steps = [
  { id: "general", title: "Geral" },
  { id: "pricing", title: "Preços" },
  { id: "billing", title: "Facturação" },
  { id: "payments", title: "Pagamentos" },
] as const;

const generalFields: {
  name: Extract<StringField, "name" | "taxId" | "email" | "phone" | "address" | "city" | "province">;
  label: string;
  type?: string;
}[] = [
  { name: "name", label: "Nome da empresa" },
  { name: "taxId", label: "NUIT", type: "text" },
  { name: "email", label: "E-mail da empresa", type: "email" },
  { name: "phone", label: "Telefone", type: "tel" },
  { name: "address", label: "Endereço" },
  { name: "city", label: "Cidade" },
  { name: "province", label: "Província" },
];

const pricingFields: {
  name: "minimumCharge" | "minimumCubicMeters" | "pricePerCubicMeter";
  label: string;
  min: string;
  step: string;
}[] = [
  { name: "minimumCharge", label: "Encargo mínimo (MT)", min: "0", step: "0.01" },
  { name: "minimumCubicMeters", label: "Consumo mínimo (m³)", min: "0", step: "1" },
  { name: "pricePerCubicMeter", label: "Preço por m³ (MT)", min: "0", step: "0.01" },
];

const billingFields: {
  name: "billingDay" | "estimatedInvoiceSampleSize" | "lateFeePercentage";
  label: string;
  min: string;
  max: string;
  step: string;
}[] = [
  { name: "billingDay", label: "Dia mensal de início das cobranças", min: "1", max: "28", step: "1" },
  { name: "estimatedInvoiceSampleSize", label: "Facturas usadas na estimativa", min: "3", max: "4", step: "1" },
  { name: "lateFeePercentage", label: "Multa após o vencimento (%)", min: "0", max: "100", step: "0.01" },
];

const paymentMethods: {
  name: PaymentField;
  label: string;
  description: string;
}[] = [
  { name: "acceptCash", label: "Dinheiro", description: "Pagamentos no balcão" },
  { name: "acceptCard", label: "Cartão", description: "Cartões de crédito e débito" },
  {
    name: "acceptBankTransfer",
    label: "Transferência bancária",
    description: "Transferências bancárias directas",
  },
  { name: "acceptEmola", label: "E-Mola", description: "Carteira móvel E-Mola" },
  { name: "acceptMpesa", label: "M-Pesa", description: "Pagamentos por M-Pesa" },
];

function isNonNegativeNumber(value: string) {
  return value.trim() !== "" && Number.isFinite(Number(value)) && Number(value) >= 0;
}

export default function OnboardingPage() {
  const [values, setValues] = useState<OnboardingValues>(initialValues);
  const [currentStep, setCurrentStep] = useState(0);
  const [completedSteps, setCompletedSteps] = useState(0);
  const [hasCompany, setHasCompany] = useState(false);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    let active = true;

    const loadProgress = async () => {
      try {
        const response = await fetch("/api/onboarding/company", {
          cache: "no-store",
        });
        const result = await response.json();
        if (!response.ok) {
          throw new Error(result.error || "Não foi possível carregar a configuração.");
        }
        if (!active) return;

        if (result.settingsOnboardingCompleted) {
          window.location.assign("/dashboard");
          return;
        }

        const company = result.company;
        const savedSteps = Number(result.settingsOnboardingStep) || 0;
        setHasCompany(Boolean(company));
        setCompletedSteps(savedSteps);
        setCurrentStep(Math.min(savedSteps, steps.length - 1));

        if (company) {
          setValues({
            ...initialValues,
            ...(savedSteps >= 1
              ? {
                  name: company.name ?? "",
                  taxId: company.taxId ?? "",
                  email: company.email ?? "",
                  phone: company.phone ?? "",
                  address: company.address ?? "",
                  city: company.city ?? "",
                  province: company.province ?? "",
                }
              : {}),
            ...(savedSteps >= 2
              ? {
                  minimumCharge: String(company.minimumCharge ?? ""),
                  minimumCubicMeters: String(company.minimumCubicMeters ?? ""),
                  pricePerCubicMeter: String(company.pricePerCubicMeter ?? ""),
                }
              : {}),
            ...(savedSteps >= 3
              ? {
                  enableEstimatedInvoices: String(company.enableEstimatedInvoices),
                  billingDay: String(company.billingDay ?? ""),
                  estimatedInvoiceSampleSize: String(
                    company.estimatedInvoiceSampleSize ?? "",
                  ),
                  lateFeePercentage: String(company.lateFeePercentage ?? ""),
                }
              : {}),
            ...(savedSteps >= 4
              ? {
                  acceptCash: company.acceptCash === true,
                  acceptCard: company.acceptCard === true,
                  acceptBankTransfer: company.acceptBankTransfer === true,
                  acceptEmola: company.acceptEmola === true,
                  acceptMpesa: company.acceptMpesa === true,
                  bankName: company.bankName ?? "",
                  bankAccount: company.bankAccount ?? "",
                  bankCode: company.bankCode ?? "",
                }
              : {}),
          });
        } else {
          const referralCode = new URLSearchParams(window.location.search)
            .get("ref")
            ?.trim()
            .toUpperCase()
            .slice(0, 21);
          if (referralCode) {
            setValues((previous) => ({ ...previous, referralCode }));
          }
        }
      } catch (loadError) {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Não foi possível carregar a configuração.",
          );
        }
      } finally {
        if (active) setIsLoading(false);
      }
    };

    void loadProgress();
    return () => {
      active = false;
    };
  }, []);

  const validateCurrentStep = () => {
    if (currentStep === 0) {
      const requiredFields = [
        values.name,
        values.taxId,
        values.email,
        values.phone,
        values.address,
        values.city,
        values.province,
      ];
      if (requiredFields.some((value) => !value.trim())) {
        return "Preencha todos os dados gerais da empresa.";
      }
      if (!isValidEmail(values.email)) {
        return "Introduza um endereço de e-mail válido para a empresa.";
      }
      if (!isValidMozambiqueTaxId(values.taxId)) {
        return MOZAMBIQUE_TAX_ID_ERROR;
      }
      if (!isValidMozambiquePhone(values.phone)) {
        return MOZAMBIQUE_PHONE_ERROR;
      }
      return "";
    }

    if (currentStep === 1) {
      if (
        !isNonNegativeNumber(values.minimumCharge) ||
        !isNonNegativeNumber(values.minimumCubicMeters) ||
        !Number.isInteger(Number(values.minimumCubicMeters)) ||
        !isNonNegativeNumber(values.pricePerCubicMeter)
      ) {
        return "Preencha todos os preços com valores válidos iguais ou superiores a zero.";
      }
      return "";
    }

    if (currentStep === 2) {
      const billingDay = Number(values.billingDay);
      const sampleSize = Number(values.estimatedInvoiceSampleSize);
      const lateFee = Number(values.lateFeePercentage);
      if (
        !["true", "false"].includes(values.enableEstimatedInvoices) ||
        !Number.isInteger(billingDay) ||
        billingDay < 1 ||
        billingDay > 28 ||
        ![3, 4].includes(sampleSize) ||
        values.estimatedInvoiceSampleSize.trim() === "" ||
        !isNonNegativeNumber(values.lateFeePercentage) ||
        lateFee > 100
      ) {
        return "Preencha todos os dados de facturação com valores válidos.";
      }
      return "";
    }

    if (!paymentMethods.some((method) => values[method.name])) {
      return "Seleccione pelo menos um método de pagamento.";
    }
    if (
      values.acceptBankTransfer &&
      (!values.bankName.trim() || !values.bankAccount.trim())
    ) {
      return "Indique o nome do banco e o número da conta para aceitar transferências.";
    }
    return "";
  };

  async function handleSaveStep(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    const validationError = validateCurrentStep();
    if (validationError) {
      setError(validationError);
      return;
    }

    const step = steps[currentStep].id;
    let stepData: Record<string, unknown>;
    if (step === "general") {
      stepData = {
        name: values.name,
        taxId: values.taxId,
        email: values.email,
        phone: values.phone,
        address: values.address,
        city: values.city,
        province: values.province,
        referralCode: values.referralCode,
      };
    } else if (step === "pricing") {
      stepData = {
        minimumCharge: values.minimumCharge,
        minimumCubicMeters: values.minimumCubicMeters,
        pricePerCubicMeter: values.pricePerCubicMeter,
      };
    } else if (step === "billing") {
      stepData = {
        enableEstimatedInvoices: values.enableEstimatedInvoices === "true",
        billingDay: values.billingDay,
        estimatedInvoiceSampleSize: values.estimatedInvoiceSampleSize,
        lateFeePercentage: values.lateFeePercentage,
      };
    } else {
      stepData = {
        acceptCash: values.acceptCash,
        acceptCard: values.acceptCard,
        acceptBankTransfer: values.acceptBankTransfer,
        acceptEmola: values.acceptEmola,
        acceptMpesa: values.acceptMpesa,
        bankName: values.bankName,
        bankAccount: values.bankAccount,
        bankCode: values.bankCode,
      };
    }

    setIsSaving(true);
    try {
      const isCreatingCompany = step === "general" && !hasCompany;
      const response = await fetch("/api/onboarding/company", {
        method: isCreatingCompany ? "POST" : "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          isCreatingCompany ? stepData : { step, data: stepData },
        ),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "Não foi possível guardar esta secção.");
      }

      if (isCreatingCompany) setHasCompany(true);
      const savedSteps =
        Number(result.settingsOnboardingStep) || currentStep + 1;
      setCompletedSteps(savedSteps);

      if (result.settingsOnboardingCompleted) {
        window.location.assign("/dashboard");
        return;
      }

      setCurrentStep(Math.min(currentStep + 1, steps.length - 1));
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Não foi possível guardar esta secção.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  if (isLoading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-neutral-light px-4">
        <p className="text-neutral-medium">A carregar a configuração...</p>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-neutral-light px-4 py-8 sm:py-10">
      <Card className="mx-auto max-w-3xl">
        <CardHeader>
          <CardTitle>Configurar a empresa</CardTitle>
          <CardDescription>
            Conclua e guarde as quatro secções para começar a utilizar o sistema.
            Pode sair e continuar mais tarde; o progresso fica guardado.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {steps.map((step, index) => {
              const isComplete = index < completedSteps;
              const isCurrent = index === currentStep;
              const canOpen = index <= completedSteps && !isSaving;
              return (
                <button
                  key={step.id}
                  type="button"
                  disabled={!canOpen}
                  onClick={() => {
                    if (canOpen) {
                      setError("");
                      setCurrentStep(index);
                    }
                  }}
                  className={`rounded-md border px-3 py-2 text-sm font-medium ${
                    isCurrent
                      ? "border-primary bg-primary text-white"
                      : isComplete
                        ? "border-green-300 bg-green-50 text-green-800"
                        : "border-neutral-200 bg-white text-neutral-medium"
                  } disabled:cursor-not-allowed`}
                  aria-current={isCurrent ? "step" : undefined}
                >
                  {index + 1}. {step.title}
                  {isComplete ? " ✓" : ""}
                </button>
              );
            })}
          </div>

          <form onSubmit={handleSaveStep} className="space-y-6">
            {currentStep === 0 && (
              <section className="space-y-4">
                <div>
                  <h2 className="text-lg font-semibold">Dados gerais</h2>
                  <p className="text-sm text-neutral-medium">
                    Todos os campos são obrigatórios, excepto o código de referência.
                  </p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  {generalFields.map((field) => (
                    <div key={field.name} className="space-y-2">
                      <Label htmlFor={field.name}>{field.label} *</Label>
                      <Input
                        id={field.name}
                        name={field.name}
                        type={field.type ?? "text"}
                        inputMode={
                          field.name === "taxId"
                            ? "numeric"
                            : field.name === "phone"
                              ? "tel"
                              : undefined
                        }
                        required
                        value={values[field.name]}
                        placeholder={
                          field.name === "taxId"
                            ? "401337881"
                            : field.name === "phone"
                              ? "+258 84 176 5234"
                              : undefined
                        }
                        onChange={(event) =>
                          setValues((previous) => ({
                            ...previous,
                            [field.name]: event.target.value,
                          }))
                        }
                        disabled={isSaving}
                      />
                    </div>
                  ))}
                  {!hasCompany && (
                    <div className="space-y-2 sm:col-span-2">
                      <Label htmlFor="referralCode">Código de referência (opcional)</Label>
                      <Input
                        id="referralCode"
                        name="referralCode"
                        placeholder="Ex.: AGUA-..."
                        value={values.referralCode}
                        onChange={(event) =>
                          setValues((previous) => ({
                            ...previous,
                            referralCode: event.target.value,
                          }))
                        }
                        disabled={isSaving}
                      />
                    </div>
                  )}
                </div>
              </section>
            )}

            {currentStep === 1 && (
              <section className="space-y-4">
                <div>
                  <h2 className="text-lg font-semibold">Preços</h2>
                  <p className="text-sm text-neutral-medium">
                    Indique os valores que serão usados no cálculo das facturas.
                  </p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  {pricingFields.map((field) => (
                    <div key={field.name} className="space-y-2">
                      <Label htmlFor={field.name}>{field.label} *</Label>
                      <Input
                        id={field.name}
                        type="number"
                        min={field.min}
                        step={field.step}
                        required
                        value={values[field.name]}
                        onChange={(event) =>
                          setValues((previous) => ({
                            ...previous,
                            [field.name]: event.target.value,
                          }))
                        }
                        disabled={isSaving}
                      />
                    </div>
                  ))}
                </div>
              </section>
            )}

            {currentStep === 2 && (
              <section className="space-y-4">
                <div>
                  <h2 className="text-lg font-semibold">Facturação</h2>
                  <p className="text-sm text-neutral-medium">
                    Preencha as regras de emissão e de estimativa.
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="enableEstimatedInvoices">
                    Emitir facturas estimadas quando não houver leitura? *
                  </Label>
                  <select
                    id="enableEstimatedInvoices"
                    required
                    value={values.enableEstimatedInvoices}
                    onChange={(event) =>
                      setValues((previous) => ({
                        ...previous,
                        enableEstimatedInvoices: event.target.value,
                      }))
                    }
                    disabled={isSaving}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  >
                    <option value="">Seleccione uma opção</option>
                    <option value="true">Sim</option>
                    <option value="false">Não</option>
                  </select>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  {billingFields.map((field) => (
                    <div key={field.name} className="space-y-2">
                      <Label htmlFor={field.name}>{field.label} *</Label>
                      <Input
                        id={field.name}
                        type="number"
                        min={field.min}
                        max={field.max}
                        step={field.step}
                        required
                        value={values[field.name]}
                        onChange={(event) =>
                          setValues((previous) => ({
                            ...previous,
                            [field.name]: event.target.value,
                          }))
                        }
                        disabled={isSaving}
                      />
                    </div>
                  ))}
                </div>
              </section>
            )}

            {currentStep === 3 && (
              <section className="space-y-4">
                <div>
                  <h2 className="text-lg font-semibold">Pagamentos</h2>
                  <p className="text-sm text-neutral-medium">
                    Escolha pelo menos um método de pagamento. Os dados bancários
                    são obrigatórios se aceitar transferências.
                  </p>
                </div>
                <div className="space-y-4">
                  {paymentMethods.map((method) => (
                    <label
                      key={method.name}
                      className="flex cursor-pointer items-start gap-3"
                    >
                      <input
                        type="checkbox"
                        checked={values[method.name]}
                        onChange={(event) =>
                          setValues((previous) => ({
                            ...previous,
                            [method.name]: event.target.checked,
                          }))
                        }
                        disabled={isSaving}
                        className="mt-1 h-4 w-4"
                      />
                      <span>
                        <span className="block font-medium">{method.label}</span>
                        <span className="text-sm text-neutral-medium">
                          {method.description}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
                {values.acceptBankTransfer && (
                  <div className="grid gap-4 border-t pt-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="bankName">Nome do banco *</Label>
                      <Input
                        id="bankName"
                        required
                        value={values.bankName}
                        onChange={(event) =>
                          setValues((previous) => ({
                            ...previous,
                            bankName: event.target.value,
                          }))
                        }
                        disabled={isSaving}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="bankAccount">Número de conta *</Label>
                      <Input
                        id="bankAccount"
                        required
                        value={values.bankAccount}
                        onChange={(event) =>
                          setValues((previous) => ({
                            ...previous,
                            bankAccount: event.target.value,
                          }))
                        }
                        disabled={isSaving}
                      />
                    </div>
                    <div className="space-y-2 sm:col-span-2">
                      <Label htmlFor="bankCode">Código do banco (opcional)</Label>
                      <Input
                        id="bankCode"
                        value={values.bankCode}
                        onChange={(event) =>
                          setValues((previous) => ({
                            ...previous,
                            bankCode: event.target.value,
                          }))
                        }
                        disabled={isSaving}
                      />
                    </div>
                  </div>
                )}
              </section>
            )}

            {error && (
              <p role="alert" className="text-sm text-red-700">
                {error}
              </p>
            )}
            <div className="flex flex-col-reverse gap-3 border-t pt-4 sm:flex-row sm:justify-between">
              <Button
                type="button"
                variant="outline"
                disabled={currentStep === 0 || isSaving}
                onClick={() => {
                  setError("");
                  setCurrentStep((step) => Math.max(step - 1, 0));
                }}
              >
                Anterior
              </Button>
              <Button type="submit" disabled={isSaving}>
                {isSaving
                  ? "A guardar..."
                  : currentStep === steps.length - 1
                    ? "Guardar e concluir"
                    : "Guardar e continuar"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
