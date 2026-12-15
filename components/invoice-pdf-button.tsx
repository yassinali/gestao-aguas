"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Download, Loader2 } from "lucide-react"
import { toast } from "sonner"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { amountInMozambicanMeticais } from "@/lib/amount-in-words"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

function escapeHtml(value: string | number | null | undefined) {
  return String(value ?? "—").replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }
    return entities[character]
  })
}

function getSafeLogoSource(source: unknown): string | null {
  if (typeof source !== "string") return null
  if (/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/i.test(source)) {
    return source
  }
  if (/^https?:\/\//i.test(source)) return source
  return source.startsWith("/") && !source.startsWith("//") ? source : null
}

function formatMaputoDateTime(date: Date): string {
  return date.toLocaleString("pt-MZ", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Africa/Maputo",
  })
}

interface InvoicePDFButtonProps {
  invoiceId: string
  invoiceNumber: string
  hasPayments: boolean
  isPaid: boolean
  showInvoiceAction?: boolean
  paymentId?: string
}

export function InvoicePDFButton({
  invoiceId,
  invoiceNumber,
  hasPayments,
  isPaid,
  showInvoiceAction = true,
  paymentId,
}: InvoicePDFButtonProps) {

  const [isLoadingFactura, setIsLoadingFactura] = useState(false)
  const [isLoadingReceipt, setIsLoadingReceipt] = useState(false)

  // -----------------------------
  // Handler para FACTURA
  // -----------------------------
  const handleDownloadInvoice = async (format: "a4" | "thermal") => {
    if (isPaid) return

    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      toast.error("Permita janelas pop-up para abrir a factura.");
      return;
    }

    try {
      setIsLoadingFactura(true)

      const response = await fetch(
        `/api/admin/invoices/pdf?invoiceId=${encodeURIComponent(invoiceId)}&format=${format}`,
      )

      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(result?.error || "Erro ao gerar factura");
      }

      const html = await response.text()
      printWindow.document.write(html)
      printWindow.document.close()
      const logo =
        printWindow.document.querySelector<HTMLImageElement>(".company-logo")
      if (logo?.src.startsWith("data:image/") && !logo.complete) {
        await new Promise<void>((resolve) => {
          logo.addEventListener("load", () => resolve(), { once: true })
          logo.addEventListener("error", () => resolve(), { once: true })
        })
      }
      printWindow.focus()
      printWindow.print()

      toast.success(
        format === "thermal"
          ? "Factura térmica carregada para impressão"
          : "Factura A4 carregada para impressão",
      )
    } catch (error) {
      console.error("Erro ao gerar PDF:", error)
      printWindow.close()
      toast.error(error instanceof Error ? error.message : "Erro ao gerar factura")
    } finally {
      setIsLoadingFactura(false)
    }
  }

  // -----------------------------
  // Handler para RECIBO DE PAGAMENTO
  // -----------------------------
  const handleDownloadReceipt = async (format: "a4" | "thermal") => {
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      toast.error("Permita janelas pop-up para abrir o recibo.");
      return;
    }

    setIsLoadingReceipt(true);
    try {
      const [paymentsResponse, companyResponse] = await Promise.all([
        fetch(
          paymentId
            ? `/api/cashier/payments?paymentId=${encodeURIComponent(paymentId)}`
            : `/api/cashier/payments?invoiceId=${encodeURIComponent(invoiceId)}`,
        ),
        fetch("/api/admin/company"),
      ]);
      const [paymentsData, companyData] = await Promise.all([
        paymentsResponse.json(),
        companyResponse.json(),
      ]);

      if (!paymentsResponse.ok) {
        throw new Error(paymentsData.error || "Não foi possível carregar os pagamentos.");
      }
      if (!companyResponse.ok) {
        throw new Error(companyData.error || "Não foi possível carregar os dados da empresa.");
      }

      const payments: {
        receiptNumber: string;
        amount: number | string;
        paymentMethod: string;
        paymentReference: string | null;
        paymentDate: string;
        client: { name: string };
        invoice: {
          invoiceNumber: string;
          issuanceDate: string;
          estimatedForPeriod: string | null;
          lateFeeAmount: number | string;
          contract: { contractNumber: number };
          meter: { zone: string | null; meterNumber: string } | null;
        };
      }[] = paymentsData.payments;
      if (!Array.isArray(payments) || payments.length === 0) {
        throw new Error("Não foram encontrados pagamentos para esta factura.");
      }
      if (typeof paymentsData.printedBy !== "string" || !paymentsData.printedBy.trim()) {
        throw new Error("Não foi possível identificar o utilizador que está a imprimir.");
      }

      const printedBy: string = paymentsData.printedBy;
      const paymentMethodLabels: Record<string, string> = {
        CASH: "Dinheiro",
        CARD: "Cartão",
        BANK_TRANSFER: "Transferência bancária",
        EMOLA: "E-Mola",
        MPESA: "M-Pesa",
      };
      const formatAmount = (amount: number) =>
        `${amount.toLocaleString("pt-MZ", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })} MT`;

      const company = companyData.company;
      const logoSource = getSafeLogoSource(company.logo);
      const logoMarkup = logoSource
        ? `<img class="company-logo" src="${escapeHtml(logoSource)}" alt="Logótipo de ${escapeHtml(company.name)}">`
        : "";
      const printedAt = formatMaputoDateTime(new Date());
      const companyInfo = [company.name, company.city]
        .filter(Boolean)
        .map((detail: string) => escapeHtml(detail))
        .join(" · ");
      const receiptMarkup = payments.map((payment) => {
        const periodDate = new Date(
          payment.invoice.estimatedForPeriod ?? payment.invoice.issuanceDate,
        );
        const rawPeriod = periodDate.toLocaleDateString("pt-MZ", {
          month: "long",
          year: "numeric",
          timeZone: "Africa/Maputo",
        }).replace(/\s+de\s+/i, "/");
        const period = rawPeriod.charAt(0).toLocaleUpperCase("pt-MZ") + rawPeriod.slice(1);
        const contractNumber = String(payment.invoice.contract.contractNumber).padStart(5, "0");
        const clientCode = payment.invoice.meter?.zone
          ? `${payment.invoice.meter.zone}-${contractNumber}`
          : contractNumber;
        const amount = Number(payment.amount);
        const fine = Number(payment.invoice.lateFeeAmount);
        const amountWords = amountInMozambicanMeticais(amount);
        const paymentDate = formatMaputoDateTime(new Date(payment.paymentDate));
        return `
          <article class="receipt">
            <header class="receipt-header">
              ${logoMarkup}
              <h1>${escapeHtml(company.name)}</h1>
              <p class="tagline">ABASTECIMENTO DE ÁGUA</p>
              <p class="subtitle">RECIBO DE PAGAMENTO</p>
            </header>
            <hr>
            <section class="details">
              <p><strong>Recibo n.º:</strong> ${escapeHtml(payment.receiptNumber)}</p>
              <p><strong>Cliente:</strong> ${escapeHtml(payment.client.name)}</p>
              <p><strong>Código:</strong> ${escapeHtml(clientCode)}</p>
              ${payment.invoice.contract.contractNumber ? `<p><strong>Contrato n.º:</strong> ${escapeHtml(String(payment.invoice.contract.contractNumber).padStart(5, "0"))}</p>` : ""}
              ${payment.invoice.meter?.meterNumber ? `<p><strong>Contador n.º:</strong> ${escapeHtml(payment.invoice.meter.meterNumber)}</p>` : ""}
              ${payment.invoice.meter?.zone ? `<p><strong>Zona:</strong> ${escapeHtml(payment.invoice.meter.zone)}</p>` : ""}
              <p><strong>Referência:</strong> ${escapeHtml(period)}</p>
              <p><strong>Factura:</strong> ${escapeHtml(payment.invoice.invoiceNumber)}</p>
              <p><strong>Data:</strong> ${escapeHtml(paymentDate)}</p>
              <p><strong>Método:</strong> ${escapeHtml(paymentMethodLabels[payment.paymentMethod] ?? payment.paymentMethod)}</p>
              ${payment.paymentReference ? `<p><strong>Referência de pagamento:</strong> ${escapeHtml(payment.paymentReference)}</p>` : ""}
            </section>
            <hr>
            <div class="amount"><span>Valor pago:</span><strong>${escapeHtml(formatAmount(amount))}</strong></div>
            <div class="amount"><span>Multa:</span><span>${escapeHtml(formatAmount(fine))}</span></div>
            <hr>
            <div class="amount total"><strong>TOTAL PAGO</strong><strong>${escapeHtml(formatAmount(amount))}</strong></div>
            <p class="amount-words"><strong>Por extenso:</strong> ${escapeHtml(amountWords)}</p>
            <hr>
            <footer>
              <p>Pagamento registado com sucesso</p>
              <p>Obrigado pela preferência!</p>
              <p class="company-info">${companyInfo}</p>
              <p class="printed-meta"><strong>Impresso por:</strong> ${escapeHtml(printedBy)}</p>
              <p class="printed-meta"><strong>Impresso em:</strong> ${escapeHtml(printedAt)}</p>
            </footer>
          </article>
        `;
      }).join("");
      const thermal = format === "thermal";
      const paperSize = thermal ? "58mm auto" : "A4";
      const paperMargin = thermal ? "0" : "15mm";
      const receiptWidth = thermal ? "58mm" : "100%";
      const receiptPadding = thermal ? "4mm 5mm" : "12mm";
      const fontSize = thermal ? "10px" : "15px";
      const headingSize = thermal ? "15px" : "28px";
      const titleSize = thermal ? "9px" : "15px";

      printWindow.document.write(`<!doctype html>
        <html lang="pt">
          <head>
            <meta charset="utf-8">
            <meta name="viewport" content="width=device-width, initial-scale=1">
            <title>Recibo ${escapeHtml(invoiceNumber)}</title>
            <style>
              @page { size: ${paperSize}; margin: ${paperMargin}; }
              * { box-sizing: border-box; }
              html, body { margin: 0; padding: 0; }
              body { color: #111; font: ${fontSize}/1.4 Arial, sans-serif; }
              .receipt {
                width: ${receiptWidth};
                padding: ${receiptPadding};
                margin: 0 auto;
                border: ${thermal ? "0" : "1px solid #ddd"};
                border-radius: ${thermal ? "0" : "4mm"};
                break-after: page;
              }
              .receipt:last-child { break-after: auto; }
              .receipt-header { text-align: center; }
              .company-logo { display: block; max-width: ${thermal ? "22mm" : "38mm"}; max-height: ${thermal ? "14mm" : "24mm"}; object-fit: contain; margin: 0 auto 2mm; }
              h1 { margin: 0; font-size: ${headingSize}; text-transform: uppercase; }
              .tagline { margin: 2mm 0 0; font-size: ${thermal ? "10px" : "16px"}; font-weight: 700; }
              .subtitle { margin: 1mm 0 0; color: #555; font-size: ${titleSize}; }
              hr { margin: ${thermal ? "3mm" : "7mm"} 0; border: 0; border-top: 1px solid #999; }
              .details p { margin: ${thermal ? "1.5mm" : "4mm"} 0; overflow-wrap: anywhere; }
              .amount { display: flex; justify-content: space-between; gap: 2mm; margin: ${thermal ? "2mm" : "5mm"} 0; }
              .total { font-size: ${thermal ? "11px" : "17px"}; }
              .amount-words { margin: ${thermal ? "2mm" : "5mm"} 0; overflow-wrap: anywhere; font-size: ${thermal ? "9px" : "13px"}; }
              footer { text-align: center; color: #444; }
              footer p { margin: ${thermal ? "2mm" : "5mm"} 0; }
              .company-info { color: #777; }
              .printed-meta { font-size: ${thermal ? "8px" : "11px"}; }
              @media screen {
                body { background: #f4f4f4; padding: 12px; }
                .receipt { background: white; max-width: ${thermal ? "58mm" : "180mm"}; }
              }
            </style>
          </head>
          <body>${receiptMarkup}</body>
        </html>`);
      printWindow.document.close();
      const receiptLogos = Array.from(
        printWindow.document.querySelectorAll<HTMLImageElement>(".company-logo"),
      );
      await Promise.all(receiptLogos.map((logo) => new Promise<void>((resolve, reject) => {
        const fail = () => reject(new Error("Não foi possível carregar o logótipo da empresa."));
        if (logo.complete) {
          if (logo.naturalWidth > 0) resolve();
          else fail();
          return;
        }
        logo.addEventListener("load", () => resolve(), { once: true });
        logo.addEventListener("error", fail, { once: true });
      })));
      printWindow.focus();
      printWindow.print();
      toast.success(
        thermal
          ? "Recibo térmico carregado para impressão"
          : "Recibo A4 carregado para impressão",
      );
    } catch (error) {
      console.error("Erro ao gerar recibo:", error);
      printWindow.close();
      toast.error(error instanceof Error ? error.message : "Não foi possível gerar o recibo.");
    } finally {
      setIsLoadingReceipt(false);
    }
  }

  return (
    <div className="flex gap-2">
      {showInvoiceAction && (
        <Tooltip>
          <TooltipTrigger asChild>
            <span
              tabIndex={0}
              className={`inline-flex ${isPaid ? "cursor-not-allowed" : "cursor-pointer"}`}
            >
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={isLoadingFactura || isPaid}
                    className={`gap-2 bg-transparent ${isPaid ? "cursor-not-allowed" : "cursor-pointer"}`}
                    aria-label={`Escolher formato para imprimir a factura ${invoiceNumber}`}
                  >
                    {isLoadingFactura
                      ? <Loader2 className="w-4 h-4 animate-spin" />
                      : <Download className="w-4 h-4" />
                    }
                    <span className="hidden sm:inline">Factura</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => void handleDownloadInvoice("a4")}>
                    Imprimir factura A4
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => void handleDownloadInvoice("thermal")}>
                    Imprimir factura térmica (58 mm)
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </span>
          </TooltipTrigger>
          <TooltipContent>
            {isPaid
              ? "Esta factura já foi paga ou cancelada e não pode ser descarregada."
              : "Escolher o formato para imprimir a factura"}
          </TooltipContent>
        </Tooltip>
      )}

      {/* Opções de impressão do recibo disponíveis quando há pagamentos */}
      {hasPayments && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              size="sm"
              variant="outline"
              disabled={isLoadingReceipt}
              className="gap-2 bg-transparent cursor-pointer text-green-600 border-green-500"
              aria-label={`Escolher formato para imprimir o recibo da factura ${invoiceNumber}`}
            >
              {isLoadingReceipt
                ? <Loader2 className="w-4 h-4 animate-spin" />
                : <Download className="w-4 h-4" />
              }
              <span className="hidden sm:inline">Recibo</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => void handleDownloadReceipt("a4")}>
              Imprimir recibo A4
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => void handleDownloadReceipt("thermal")}>
              Imprimir recibo térmico (58 mm)
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  )
}
