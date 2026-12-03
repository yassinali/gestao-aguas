"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Download, Loader2 } from "lucide-react"
import { toast } from "sonner"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { addLogoToPdf, prepareLogoForPdf } from "@/lib/pdf-logo"

interface InvoicePDFButtonProps {
  invoiceId: string
  invoiceNumber: string
  consumption: number
  hasPayments: boolean
  isPaid: boolean
}

export function InvoicePDFButton({
  invoiceId,
  invoiceNumber,
  consumption,
  hasPayments,
  isPaid,
}: InvoicePDFButtonProps) {

  const [isLoadingFactura, setIsLoadingFactura] = useState(false)
  const [isLoadingReceipt, setIsLoadingReceipt] = useState(false)

  // -----------------------------
  // Handler para FACTURA
  // -----------------------------
  const handleDownloadInvoice = async () => {
    if (isPaid) return

    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      toast.error("Permita janelas pop-up para abrir a factura.");
      return;
    }

    try {
      setIsLoadingFactura(true)

      const response = await fetch(`/api/admin/invoices/pdf?invoiceId=${invoiceId}`)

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

      toast.success("Factura carregada para impressão")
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
  const handleDownloadReceipt = async () => {
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      toast.error("Permita janelas pop-up para abrir o recibo.");
      return;
    }

    setIsLoadingReceipt(true);
    try {
      const [paymentsResponse, companyResponse] = await Promise.all([
        fetch(`/api/cashier/payments?invoiceId=${encodeURIComponent(invoiceId)}`),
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
      }[] = paymentsData.payments;
      if (!Array.isArray(payments) || payments.length === 0) {
        throw new Error("Não foram encontrados pagamentos para esta factura.");
      }

      const { jsPDF } = await import("jspdf");
      const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
      const companyLogo = await prepareLogoForPdf(companyData.company.logo);
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const margin = 20;
      const contentWidth = pageWidth - margin * 2;
      const colors = {
        ink: [27, 44, 40] as const,
        muted: [104, 119, 114] as const,
        green: [31, 102, 75] as const,
        paleGreen: [239, 247, 243] as const,
        border: [218, 228, 223] as const,
        white: [255, 255, 255] as const,
      };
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

      for (const [index, payment] of payments.entries()) {
        if (index > 0) pdf.addPage();

        pdf.setFillColor(...colors.green);
        pdf.roundedRect(margin, 12, contentWidth, 2, 1, 1, "F");

        addLogoToPdf(pdf, companyLogo, {
          x: margin,
          y: 16,
          width: 20,
          height: 16,
        });
        pdf.setTextColor(...colors.ink);
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(17);
        pdf.text(companyData.company.name, margin + 25, 25);

        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(8.5);
        pdf.setTextColor(...colors.muted);
        const companyInfo = [
          companyData.company.address,
          companyData.company.phone,
          companyData.company.email,
        ].filter(Boolean).join(" · ");
        if (companyInfo) {
          pdf.text(
            pdf.splitTextToSize(companyInfo, contentWidth - 25),
            margin + 25,
            32,
          );
        }

        pdf.setDrawColor(...colors.border);
        pdf.line(margin, 44, pageWidth - margin, 44);

        pdf.setTextColor(...colors.green);
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(20);
        pdf.text("RECIBO", pageWidth / 2, 61, { align: "center" });
        pdf.setTextColor(...colors.muted);
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(9);
        pdf.text("COMPROVATIVO DE PAGAMENTO", pageWidth / 2, 68, { align: "center" });
        pdf.setFillColor(...colors.paleGreen);
        pdf.roundedRect(pageWidth / 2 - 35, 75, 70, 10, 3, 3, "F");
        pdf.setTextColor(...colors.green);
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(9);
        pdf.text(payment.receiptNumber, pageWidth / 2, 81.5, { align: "center" });

        const leftX = margin;
        const rightX = pageWidth / 2 + 5;
        const detailY = 101;
        const detailHeight = 70;
        pdf.setTextColor(...colors.green);
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(8);
        pdf.text("DADOS DO PAGAMENTO", margin, detailY - 5);
        pdf.setFillColor(...colors.white);
        pdf.setDrawColor(...colors.border);
        pdf.roundedRect(margin, detailY, contentWidth, detailHeight, 3, 3, "FD");

        const field = (label: string, value: string, x: number, y: number, width: number) => {
          pdf.setTextColor(...colors.muted);
          pdf.setFont("helvetica", "bold");
          pdf.setFontSize(7.5);
          pdf.text(label, x, y);
          pdf.setTextColor(...colors.ink);
          pdf.setFont("helvetica", "normal");
          pdf.setFontSize(10);
          pdf.text(pdf.splitTextToSize(value || "—", width), x, y + 6);
        };

        field("CLIENTE", payment.client.name, leftX + 7, detailY + 13, contentWidth - 14);
        field(
          "FACTURA",
          invoiceNumber,
          leftX + 7,
          detailY + 35,
          contentWidth / 2 - 14
        );
        field(
          "DATA DO PAGAMENTO",
          new Date(payment.paymentDate).toLocaleDateString("pt-MZ"),
          rightX,
          detailY + 35,
          contentWidth / 2 - 14
        );
        field("MÉTODO DE PAGAMENTO", paymentMethodLabels[payment.paymentMethod] ?? payment.paymentMethod,
          leftX + 7, detailY + 55, contentWidth / 2 - 14);
        if (payment.paymentReference) {
          field("REFERÊNCIA", payment.paymentReference, rightX, detailY + 55, contentWidth / 2 - 14);
        }

        const highlightY = detailY + detailHeight + 12;
        const highlightGap = 8;
        const highlightWidth = (contentWidth - highlightGap) / 2;
        pdf.setFillColor(...colors.paleGreen);
        pdf.setDrawColor(...colors.border);
        pdf.roundedRect(margin, highlightY, highlightWidth, 43, 3, 3, "FD");
        pdf.setFillColor(250, 250, 249);
        pdf.roundedRect(
          margin + highlightWidth + highlightGap,
          highlightY,
          highlightWidth,
          43,
          3,
          3,
          "FD"
        );

        pdf.setTextColor(...colors.green);
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(7.5);
        pdf.text("CONSUMO DE ÁGUA", margin + 7, highlightY + 12);
        pdf.setTextColor(...colors.ink);
        pdf.setFontSize(17);
        pdf.text(
          `${Number(consumption).toLocaleString("pt-MZ")} m³`,
          margin + 7,
          highlightY + 30
        );

        pdf.setTextColor(...colors.muted);
        pdf.setFontSize(7.5);
        pdf.text("VALOR RECEBIDO", margin + highlightWidth + highlightGap + 7, highlightY + 12);
        pdf.setTextColor(...colors.ink);
        pdf.setFontSize(17);
        pdf.text(
          formatAmount(Number(payment.amount)),
          margin + highlightWidth + highlightGap + 7,
          highlightY + 30
        );

        const footerY = pageHeight - 22;
        pdf.setDrawColor(...colors.border);
        pdf.line(margin, footerY - 7, pageWidth - margin, footerY - 7);
        pdf.setTextColor(...colors.muted);
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(8);
        pdf.text(
          `Emitido em ${new Date().toLocaleString("pt-MZ")}`,
          pageWidth / 2,
          footerY,
          { align: "center" }
        );
      }

      pdf.autoPrint({ variant: "javascript" });
      const pdfUrl = URL.createObjectURL(pdf.output("blob"));
      printWindow.location.href = pdfUrl;
      toast.success("Recibo enviado para impressão");
    } catch (error) {
      console.error("Erro ao gerar recibo PDF:", error);
      printWindow.close();
      toast.error(error instanceof Error ? error.message : "Não foi possível gerar o recibo PDF.");
    } finally {
      setIsLoadingReceipt(false);
    }
  }

  return (
    <div className="flex gap-2">
      <Tooltip>
        <TooltipTrigger asChild>
          <span
            tabIndex={0}
            className={`inline-flex ${isPaid ? "cursor-not-allowed" : "cursor-pointer"}`}
          >
            <Button
              size="sm"
              variant="outline"
              onClick={handleDownloadInvoice}
              disabled={isLoadingFactura || isPaid}
              className={`gap-2 bg-transparent ${isPaid ? "cursor-not-allowed" : "cursor-pointer"}`}
              aria-label={`Descarregar factura ${invoiceNumber} em PDF`}
            >
              {isLoadingFactura
                ? <Loader2 className="w-4 h-4 animate-spin" />
                : <Download className="w-4 h-4" />
              }
              <span className="hidden sm:inline">Factura</span>
            </Button>
          </span>
        </TooltipTrigger>
        <TooltipContent>
          {isPaid
            ? "Esta factura já foi paga e não pode ser descarregada."
            : "Descarregar factura como PDF"}
        </TooltipContent>
      </Tooltip>

      {/* -------------------------------
         BOTÃO PDF RECIBO — Mostra SOMENTE se tem pagamentos
      --------------------------------*/}
      {hasPayments && (
        <Button
          size="sm"
          variant="outline"
          onClick={handleDownloadReceipt}
          disabled={isLoadingReceipt}
          className="gap-2 bg-transparent cursor-pointer text-green-600 border-green-500"
          title="Abrir recibo em PDF para impressão"
          aria-label={`Imprimir recibo da factura ${invoiceNumber} em PDF`}
        >
          {isLoadingReceipt
            ? <Loader2 className="w-4 h-4 animate-spin" />
            : <Download className="w-4 h-4" />
          }
          <span className="hidden sm:inline">Recibo</span>
        </Button>
      )}
    </div>
  )
}
