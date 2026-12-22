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
  | "logo"
  | "minimumCharge"
  | "minimumCubicMeters"
  | "pricePerCubicMeter"
  | "enableEstimatedInvoices"
  | "billingDay"
  | "billingDueDay"
  | "billingDueNextMonth"
  | "estimatedInvoiceSampleSize"
  | "lateFeePercentage"
  | "cutNoticeMinOverdueDays"
  | "cutNoticeMinimumDebt"
  | "cutOrderDelayDays"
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
  Record<PaymentField, boolean> & {
    bankAccounts: { bankName: string; bankAccount: string; bankCode: string }[];
    emolaNumbers: string[];
    mpesaNumbers: string[];
  };

const initialValues: OnboardingValues = {
  name: "",
  taxId: "",
  email: "",
  phone: "",
  address: "",
  city: "",
  province: "",
  referralCode: "",
  logo: "",
  minimumCharge: "",
  minimumCubicMeters: "",
  pricePerCubicMeter: "",
  enableEstimatedInvoices: "",
  billingDay: "27",
  billingDueDay: "",
  billingDueNextMonth: "false",
  estimatedInvoiceSampleSize: "4",
  lateFeePercentage: "0",
  cutNoticeMinOverdueDays: "60",
  cutNoticeMinimumDebt: "",
  cutOrderDelayDays: "30",
  acceptCash: false,
  acceptCard: false,
  acceptBankTransfer: false,
  acceptEmola: false,
  acceptMpesa: false,
  bankName: "",
  bankAccount: "",
  bankCode: "",
  bankAccounts: [],
  emolaNumbers: [],
  mpesaNumbers: [],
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
  const [companyEmailVerified, setCompanyEmailVerified] = useState(false);
  const [companyEmailVerificationToken, setCompanyEmailVerificationToken] =
    useState("");
  const [companyEmailOtpStage, setCompanyEmailOtpStage] = useState(false);
  const [companyEmailOtp, setCompanyEmailOtp] = useState("");
  const [isSendingCompanyEmailOtp, setIsSendingCompanyEmailOtp] =
    useState(false);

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
                  logo: company.logo ?? "",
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
                  billingDueDay:
                    company.billingDueDay === null ||
                    company.billingDueDay === undefined
                      ? ""
                      : String(company.billingDueDay),
                  billingDueNextMonth: String(company.billingDueNextMonth === true),
                  estimatedInvoiceSampleSize: String(
                    company.estimatedInvoiceSampleSize ?? "",
                  ),
                  lateFeePercentage: String(company.lateFeePercentage ?? ""),
                  cutNoticeMinOverdueDays: String(
                    company.cutNoticeMinOverdueDays ?? 60,
                  ),
                  cutNoticeMinimumDebt:
                    company.cutNoticeMinimumDebt === null ||
                    company.cutNoticeMinimumDebt === undefined
                      ? ""
                      : String(company.cutNoticeMinimumDebt),
                  cutOrderDelayDays: String(company.cutOrderDelayDays ?? 30),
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
                  bankAccounts: Array.isArray(company.bankAccounts) &&
                  company.bankAccounts.length > 0
                    ? company.bankAccounts
                        .map((account: Record<string, unknown>) => ({
                          bankName: String(account.bankName ?? ""),
                          bankAccount: String(account.bankAccount ?? ""),
                          bankCode: String(account.bankCode ?? ""),
                        }))
                        .filter((account: { bankName: string; bankAccount: string; bankCode: string }) =>
                          account.bankName || account.bankAccount || account.bankCode,
                        )
                    : company.acceptBankTransfer &&
                        (company.bankName || company.bankAccount || company.bankCode)
                      ? [{
                          bankName: company.bankName ?? "",
                          bankAccount: company.bankAccount ?? "",
                          bankCode: company.bankCode ?? "",
                        }]
                      : [],
                  emolaNumbers: Array.isArray(company.emolaNumbers)
                    ? company.emolaNumbers.map(String).filter(Boolean)
                    : company.emolaNumber
                      ? [company.emolaNumber]
                      : [],
                  mpesaNumbers: Array.isArray(company.mpesaNumbers)
                    ? company.mpesaNumbers.map(String).filter(Boolean)
                    : company.mpesaNumber
                      ? [company.mpesaNumber]
                      : [],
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
      if (!companyEmailVerified || !companyEmailVerificationToken) {
        return "Confirme o e-mail da empresa com o código OTP antes de continuar.";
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
      const billingDueDay =
        values.billingDueDay.trim() === "" ? null : Number(values.billingDueDay);
      const sampleSize = Number(values.estimatedInvoiceSampleSize);
      const lateFee = Number(values.lateFeePercentage);
      const cutNoticeDays = Number(values.cutNoticeMinOverdueDays);
      const cutMinimumDebt =
        values.cutNoticeMinimumDebt.trim() === ""
          ? null
          : Number(values.cutNoticeMinimumDebt);
      const cutOrderDays = Number(values.cutOrderDelayDays);
      if (
        !["true", "false"].includes(values.enableEstimatedInvoices) ||
        !Number.isInteger(billingDay) ||
        billingDay < 1 ||
        billingDay > 28 ||
        (billingDueDay !== null &&
          (!Number.isInteger(billingDueDay) ||
            billingDueDay < 1 ||
            billingDueDay > 28 ||
            billingDueDay === billingDay)) ||
        ![3, 4].includes(sampleSize) ||
        values.estimatedInvoiceSampleSize.trim() === "" ||
        !isNonNegativeNumber(values.lateFeePercentage) ||
        lateFee > 100 ||
        !Number.isInteger(cutNoticeDays) ||
        cutNoticeDays < 1 ||
        cutNoticeDays > 365 ||
        (cutMinimumDebt !== null &&
          (!Number.isFinite(cutMinimumDebt) || cutMinimumDebt < 0)) ||
        !Number.isInteger(cutOrderDays) ||
        cutOrderDays < 1 ||
        cutOrderDays > 365
      ) {
        return "Preencha todos os dados de facturação com valores válidos.";
      }
      return "";
    }

    if (!paymentMethods.some((method) => values[method.name])) {
      return "Seleccione pelo menos um método de pagamento.";
    }
    if (values.acceptBankTransfer) {
      if (
        values.bankAccounts.length === 0 ||
        values.bankAccounts.some(
          (account) => !account.bankName.trim() || !account.bankAccount.trim(),
        )
      ) {
        return "Indique o nome do banco e o número da conta para aceitar transferências.";
      }
    }
    if (
      values.acceptEmola &&
      values.emolaNumbers.filter((number) => number.trim()).length === 0
    ) {
      return "Indique o número de telefone para pagamentos por E-Mola.";
    }
    if (
      values.acceptMpesa &&
      values.mpesaNumbers.filter((number) => number.trim()).length === 0
    ) {
      return "Indique o número de telefone para pagamentos por M-Pesa.";
    }
    return "";
  };

  const isCurrentStepComplete = !validateCurrentStep();

  async function sendCompanyEmailOtp() {
    setError("");
    if (!isValidEmail(values.email)) {
      setError("Introduza um endereço de e-mail válido para a empresa.");
      return;
    }

    setIsSendingCompanyEmailOtp(true);
    try {
      const response = await fetch("/api/onboarding/company-email/otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: values.email }),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "Não foi possível enviar o código.");
      }
      setCompanyEmailOtp("");
      setCompanyEmailOtpStage(true);
    } catch (sendError) {
      setError(
        sendError instanceof Error
          ? sendError.message
          : "Não foi possível enviar o código.",
      );
    } finally {
      setIsSendingCompanyEmailOtp(false);
    }
  }

  async function verifyCompanyEmailOtp() {
    setError("");
    if (!/^\d{6}$/.test(companyEmailOtp)) {
      setError("Introduza o código OTP de 6 dígitos.");
      return;
    }

    setIsSaving(true);
    try {
      const response = await fetch("/api/onboarding/company-email/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: values.email,
          otp: companyEmailOtp,
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "Não foi possível verificar o e-mail.");
      }
      setCompanyEmailVerified(true);
      setCompanyEmailVerificationToken(result.ticket);
      setCompanyEmailOtpStage(false);
      setCompanyEmailOtp("");
    } catch (verifyError) {
      setError(
        verifyError instanceof Error
          ? verifyError.message
          : "Não foi possível verificar o e-mail.",
      );
    } finally {
      setIsSaving(false);
    }
  }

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
        logo: values.logo,
        referralCode: values.referralCode,
        companyEmailVerificationToken,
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
        billingDueDay: values.billingDueDay || null,
        billingDueNextMonth: values.billingDueNextMonth === "true",
        estimatedInvoiceSampleSize: values.estimatedInvoiceSampleSize,
        lateFeePercentage: values.lateFeePercentage,
        cutNoticeMinOverdueDays: values.cutNoticeMinOverdueDays,
        cutNoticeMinimumDebt: values.cutNoticeMinimumDebt || null,
        cutOrderDelayDays: values.cutOrderDelayDays,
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
        bankAccounts: values.bankAccounts,
        emolaNumbers: values.emolaNumbers,
        mpesaNumbers: values.mpesaNumbers,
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

          <form
            onSubmit={handleSaveStep}
            onChange={() => {
              if (error) setError("");
            }}
            className="space-y-6"
          >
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
                          {
                            setValues((previous) => ({
                              ...previous,
                              [field.name]: event.target.value,
                            }));
                            if (field.name === "email") {
                              setCompanyEmailVerified(false);
                              setCompanyEmailVerificationToken("");
                              setCompanyEmailOtpStage(false);
                              setCompanyEmailOtp("");
                            }
                          }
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
                <div className="rounded-md border bg-neutral-50 p-4">
                  <div className="space-y-3">
                    <div>
                      <h3 className="font-medium">Verificação do e-mail da empresa</h3>
                      <p className="text-xs text-neutral-medium">
                        Confirme este endereço antes de guardar os dados gerais.
                      </p>
                    </div>
                    {!companyEmailVerified ? (
                      <>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={sendCompanyEmailOtp}
                          disabled={
                            isSaving ||
                            isSendingCompanyEmailOtp ||
                            !isValidEmail(values.email)
                          }
                        >
                          {isSendingCompanyEmailOtp
                            ? "A enviar código..."
                            : companyEmailOtpStage
                              ? "Enviar novo código"
                              : "Enviar código OTP"}
                        </Button>
                        {companyEmailOtpStage && (
                          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                            <div className="space-y-2">
                              <Label htmlFor="companyEmailOtp">
                                Código de 6 dígitos
                              </Label>
                              <Input
                                id="companyEmailOtp"
                                inputMode="numeric"
                                autoComplete="one-time-code"
                                maxLength={6}
                                value={companyEmailOtp}
                                onChange={(event) =>
                                  setCompanyEmailOtp(
                                    event.target.value.replace(/\D/g, ""),
                                  )
                                }
                                disabled={isSaving}
                              />
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              onClick={verifyCompanyEmailOtp}
                              disabled={isSaving || companyEmailOtp.length !== 6}
                            >
                              Confirmar e-mail
                            </Button>
                          </div>
                        )}
                      </>
                    ) : (
                      <p className="text-sm font-medium text-green-700">
                        E-mail da empresa confirmado.
                      </p>
                    )}
                  </div>
                </div>
                <div className="space-y-2 border-t pt-4">
                  <Label htmlFor="logo">Logótipo da empresa (opcional)</Label>
                  {values.logo && (
                    <img
                      src={values.logo}
                      alt="Pré-visualização do logótipo"
                      className="max-h-24 max-w-48 rounded border object-contain p-2"
                    />
                  )}
                  <Input
                    id="logo"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    disabled={isSaving}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = "";
                      if (!file) return;
                      if (file.size > 1024 * 1024) {
                        setError("O logótipo deve ter no máximo 1 MB.");
                        return;
                      }
                      if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
                        setError("Use um ficheiro PNG, JPG ou WebP.");
                        return;
                      }
                      const reader = new FileReader();
                      reader.onload = () => {
                        const result = reader.result;
                        if (typeof result === "string") {
                          setValues((previous) => ({ ...previous, logo: result }));
                          setError("");
                        }
                      };
                      reader.readAsDataURL(file);
                    }}
                  />
                  {values.logo && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setValues((previous) => ({ ...previous, logo: "" }))}
                    >
                      Remover logótipo
                    </Button>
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
              <section className="space-y-5">
                <div>
                  <h2 className="text-lg font-semibold">Facturação</h2>
                  <p className="text-sm text-neutral-medium">
                    Configure por ordem: emissão das facturas, período de cobrança,
                    multas e avisos de corte.
                  </p>
                </div>
                <div className="rounded-lg border bg-neutral-50 p-4 space-y-4">
                  <div>
                    <h3 className="font-semibold">1. Emissão de facturas</h3>
                    <p className="mt-1 text-xs text-neutral-medium">
                      Defina como o sistema calcula uma factura quando não existe
                      leitura do contador no período.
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
                      <option value="true">Sim, emitir automaticamente</option>
                      <option value="false">Não emitir automaticamente</option>
                    </select>
                  </div>
                  <div className="max-w-sm space-y-2">
                      <Label htmlFor="estimatedInvoiceSampleSize">
                        Facturas reais usadas na estimativa *
                      </Label>
                      <select
                        id="estimatedInvoiceSampleSize"
                        required
                        value={values.estimatedInvoiceSampleSize}
                        onChange={(event) =>
                          setValues((previous) => ({
                            ...previous,
                            estimatedInvoiceSampleSize: event.target.value,
                          }))
                        }
                        disabled={isSaving}
                        className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                      >
                        <option value="">Seleccione</option>
                        <option value="3">Últimas 3 facturas</option>
                        <option value="4">Últimas 4 facturas</option>
                      </select>
                      <p className="text-xs text-neutral-medium">
                        O consumo estimado será calculado pela média do consumo das
                        últimas 3 ou 4 facturas que tenham leituras reais.
                      </p>
                  </div>
                </div>

                <div className="rounded-lg border bg-neutral-50 p-4 space-y-4">
                  <div>
                    <h3 className="font-semibold">2. Período de cobrança</h3>
                    <p className="mt-1 text-xs text-neutral-medium">
                      Defina o início e o fim do prazo mensal de pagamento.
                    </p>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="billingDay">
                        Dia mensal de início da cobrança *
                      </Label>
                      <Input
                        id="billingDay"
                        type="number"
                        min="1"
                        max="28"
                        step="1"
                        required
                        value={values.billingDay}
                        onChange={(event) =>
                          setValues((previous) => ({
                            ...previous,
                            billingDay: event.target.value,
                          }))
                        }
                        disabled={isSaving}
                      />
                      <p className="text-xs text-neutral-medium">
                        Dia em que o sistema inicia a emissão mensal.
                      </p>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="billingDueDay">
                        Dia mensal de fim da cobrança / vencimento
                      </Label>
                      <Input
                        id="billingDueDay"
                        type="number"
                        min="1"
                        max="28"
                        step="1"
                        value={values.billingDueDay}
                        onChange={(event) =>
                          setValues((previous) => ({
                            ...previous,
                            billingDueDay: event.target.value,
                          }))
                        }
                        disabled={isSaving}
                      />
                      <p className="text-xs text-neutral-medium">
                        Último dia para pagamento. Se ficar vazio, mantém-se o
                        prazo padrão de 15 dias.
                      </p>
                    </div>
                  </div>
                  {values.billingDueDay &&
                    Number(values.billingDueDay) < Number(values.billingDay) && (
                      <p className="text-xs text-neutral-medium">
                        Como o fim da cobrança é anterior ao início, o vencimento
                        será no mês seguinte.
                      </p>
                    )}
                  {values.billingDueDay &&
                    Number(values.billingDueDay) === Number(values.billingDay) && (
                      <p className="text-xs text-red-700">
                        O dia de fim da cobrança deve ser diferente do dia de início.
                      </p>
                    )}
                  {values.billingDueDay &&
                    Number(values.billingDueDay) > Number(values.billingDay) && (
                      <label className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={values.billingDueNextMonth === "true"}
                          onChange={(event) =>
                            setValues((previous) => ({
                              ...previous,
                              billingDueNextMonth: String(event.target.checked),
                            }))
                          }
                          disabled={isSaving}
                          className="h-4 w-4"
                        />
                        O fim da cobrança ocorre no mês seguinte
                      </label>
                    )}
                </div>

                <div className="rounded-lg border bg-neutral-50 p-4 space-y-4">
                  <div>
                    <h3 className="font-semibold">3. Multas</h3>
                    <p className="mt-1 text-xs text-neutral-medium">
                      Configure a multa aplicada após o vencimento da factura.
                    </p>
                  </div>
                  <div className="max-w-sm space-y-2">
                    <Label htmlFor="lateFeePercentage">
                      Multa após o vencimento (%) *
                    </Label>
                    <Input
                      id="lateFeePercentage"
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      required
                      value={values.lateFeePercentage}
                      onChange={(event) =>
                        setValues((previous) => ({
                          ...previous,
                          lateFeePercentage: event.target.value,
                        }))
                      }
                      disabled={isSaving}
                    />
                    <p className="text-xs text-neutral-medium">
                      Aplicada uma única vez ao saldo em aberto no dia seguinte
                      ao vencimento. Use 0 para desactivar.
                    </p>
                  </div>
                </div>

                <div className="rounded-lg border bg-neutral-50 p-4 space-y-4">
                  <div>
                    <h3 className="font-semibold">4. Avisos e ordens de corte</h3>
                    <p className="mt-1 text-xs text-neutral-medium">
                      Configure quando avisar o cliente e quando criar a ordem de
                      corte após uma dívida continuar por pagar.
                    </p>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="cutNoticeMinOverdueDays">
                        Dias para emitir o aviso após o vencimento *
                      </Label>
                      <Input
                        id="cutNoticeMinOverdueDays"
                        type="number"
                        min="1"
                        max="365"
                        required
                        value={values.cutNoticeMinOverdueDays}
                        onChange={(event) =>
                          setValues((previous) => ({
                            ...previous,
                            cutNoticeMinOverdueDays: event.target.value,
                          }))
                        }
                        disabled={isSaving}
                      />
                      <p className="text-xs text-neutral-medium">
                        Conta a partir da próxima factura mensal após o vencimento.
                        Padrão: 60 dias.
                      </p>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="cutOrderDelayDays">
                        Dias após o aviso para emitir a ordem de corte *
                      </Label>
                      <Input
                        id="cutOrderDelayDays"
                        type="number"
                        min="1"
                        max="365"
                        required
                        value={values.cutOrderDelayDays}
                        onChange={(event) =>
                          setValues((previous) => ({
                            ...previous,
                            cutOrderDelayDays: event.target.value,
                          }))
                        }
                        disabled={isSaving}
                      />
                      <p className="text-xs text-neutral-medium">
                        Só cria a ordem se a dívida continuar por pagar. Padrão:
                        30 dias.
                      </p>
                    </div>
                  </div>
                  <div className="max-w-sm space-y-2">
                    <Label htmlFor="cutNoticeMinimumDebt">
                      Dívida mínima para emitir avisos (MT, opcional)
                    </Label>
                    <Input
                      id="cutNoticeMinimumDebt"
                      type="number"
                      min="0"
                      step="0.01"
                      value={values.cutNoticeMinimumDebt}
                      onChange={(event) =>
                        setValues((previous) => ({
                          ...previous,
                          cutNoticeMinimumDebt: event.target.value,
                        }))
                      }
                      disabled={isSaving}
                    />
                    <p className="text-xs text-neutral-medium">
                      Inclui o saldo principal e multas. Deixe vazio para não exigir
                      um valor mínimo.
                    </p>
                  </div>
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
                  <div className="space-y-3 border-t pt-4">
                    <div className="flex items-center justify-between">
                      <h3 className="font-semibold">Contas bancárias</h3>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setValues((previous) => ({
                            ...previous,
                            bankAccounts: [
                              ...previous.bankAccounts,
                              { bankName: "", bankAccount: "", bankCode: "" },
                            ],
                          }))
                        }
                        disabled={isSaving}
                      >
                        Adicionar conta
                      </Button>
                    </div>
                    {values.bankAccounts.map((account, index) => (
                      <div key={index} className="grid gap-3 rounded-md border p-3 sm:grid-cols-3">
                        <Input
                          aria-label={`Nome do banco ${index + 1}`}
                          placeholder="Nome do banco"
                          value={account.bankName}
                          onChange={(event) =>
                            setValues((previous) => ({
                              ...previous,
                              bankAccounts: previous.bankAccounts.map((item, itemIndex) =>
                                itemIndex === index ? { ...item, bankName: event.target.value } : item,
                              ),
                            }))
                          }
                          disabled={isSaving}
                        />
                        <Input
                          aria-label={`Número da conta ${index + 1}`}
                          placeholder="Número da conta"
                          value={account.bankAccount}
                          onChange={(event) =>
                            setValues((previous) => ({
                              ...previous,
                              bankAccounts: previous.bankAccounts.map((item, itemIndex) =>
                                itemIndex === index ? { ...item, bankAccount: event.target.value } : item,
                              ),
                            }))
                          }
                          disabled={isSaving}
                        />
                        <div className="flex gap-2">
                          <Input
                            aria-label={`Código do banco ${index + 1}`}
                            placeholder="Código (opcional)"
                            value={account.bankCode}
                            onChange={(event) =>
                              setValues((previous) => ({
                                ...previous,
                                bankAccounts: previous.bankAccounts.map((item, itemIndex) =>
                                  itemIndex === index ? { ...item, bankCode: event.target.value } : item,
                                ),
                              }))
                            }
                            disabled={isSaving}
                          />
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              setValues((previous) => ({
                                ...previous,
                                bankAccounts: previous.bankAccounts.filter((_, itemIndex) => itemIndex !== index),
                              }))
                            }
                            disabled={isSaving}
                          >
                            Remover
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {values.acceptEmola && (
                  <div className="space-y-2 border-t pt-4">
                    <Label>Números E-Mola</Label>
                    {values.emolaNumbers.map((number, index) => (
                      <div key={index} className="flex gap-2">
                        <Input
                          type="tel"
                          value={number}
                          placeholder="+258 84 123 4567"
                          onChange={(event) =>
                            setValues((previous) => ({
                              ...previous,
                              emolaNumbers: previous.emolaNumbers.map((item, itemIndex) =>
                                itemIndex === index ? event.target.value : item,
                              ),
                            }))
                          }
                          disabled={isSaving}
                        />
                        <Button type="button" variant="outline" onClick={() =>
                          setValues((previous) => ({
                            ...previous,
                            emolaNumbers: previous.emolaNumbers.filter((_, itemIndex) => itemIndex !== index),
                          }))
                        } disabled={isSaving}>Remover</Button>
                      </div>
                    ))}
                    <Button type="button" variant="outline" size="sm" onClick={() =>
                      setValues((previous) => ({ ...previous, emolaNumbers: [...previous.emolaNumbers, ""] }))
                    } disabled={isSaving}>Adicionar número E-Mola</Button>
                  </div>
                )}
                {values.acceptMpesa && (
                  <div className="space-y-2 border-t pt-4">
                    <Label>Números M-Pesa</Label>
                    {values.mpesaNumbers.map((number, index) => (
                      <div key={index} className="flex gap-2">
                        <Input
                          type="tel"
                          value={number}
                          placeholder="+258 84 123 4567"
                          onChange={(event) =>
                            setValues((previous) => ({
                              ...previous,
                              mpesaNumbers: previous.mpesaNumbers.map((item, itemIndex) =>
                                itemIndex === index ? event.target.value : item,
                              ),
                            }))
                          }
                          disabled={isSaving}
                        />
                        <Button type="button" variant="outline" onClick={() =>
                          setValues((previous) => ({
                            ...previous,
                            mpesaNumbers: previous.mpesaNumbers.filter((_, itemIndex) => itemIndex !== index),
                          }))
                        } disabled={isSaving}>Remover</Button>
                      </div>
                    ))}
                    <Button type="button" variant="outline" size="sm" onClick={() =>
                      setValues((previous) => ({ ...previous, mpesaNumbers: [...previous.mpesaNumbers, ""] }))
                    } disabled={isSaving}>Adicionar número M-Pesa</Button>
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
              <Button
                type="submit"
                disabled={isSaving || !isCurrentStepComplete}
              >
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
