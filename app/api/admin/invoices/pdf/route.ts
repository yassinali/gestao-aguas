import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";
import { getRequestCompanyId, hasCompanyRoleAccess } from "@/lib/super-admin-company";
import { normalizeBankAccounts, normalizePaymentNumbers } from "@/lib/company-payment-details";

function escapeHtml(value: string | number | null | undefined) {
  return String(value ?? "—").replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character];
  });
}

function getSafeImageSource(source: string | null) {
  if (!source) return null;
  if (/^data:image\/(?:png|jpeg|webp);base64,/i.test(source)) return source;
  if (/^https?:\/\//i.test(source)) return source;
  if (source.startsWith("/") && !source.startsWith("//")) return source;
  return null;
}

export async function GET(request: Request) {
  try {
    const session = await auth.api.getSession({ headers: request.headers });

    if (!session || !hasCompanyRoleAccess(session.user, ["CASHIER", "ADMIN"])) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const companyId = getRequestCompanyId(request, session.user);
    if (!companyId) {
      return NextResponse.json({ error: "Seleccione uma empresa." }, { status: 400 });
    }

    const { searchParams } = new URL(request.url);
    const invoiceId = searchParams.get("invoiceId");
    const format = searchParams.get("format") === "thermal" ? "thermal" : "a4";
    if (!invoiceId) {
      return NextResponse.json({ error: "invoiceId is required" }, { status: 400 });
    }

    const invoice = await prisma.invoice.findUnique({
      where: { id: invoiceId },
      select: {
        id: true,
        invoiceNumber: true,
        companyId: true,
        contract: {
          select: {
            contractNumber: true,
            client: {
              select: {
                id: true,
                name: true,
                email: true,
                address: true,
              },
            },
          },
        },
        meterId: true,
        consumption: true,
        billedConsumption: true,
        estimatedConsumptionApplied: true,
        consumptionCreditApplied: true,
        consumptionCreditRemaining: true,
        reconciledEstimates: {
          select: {
            estimatedConsumption: true,
            estimatedInvoice: {
              select: {
                invoiceNumber: true,
                estimatedForPeriod: true,
              },
            },
          },
        },
        previousReading: true,
        currentReading: true,
        baseCharge: true,
        unitPrice: true,
        totalAmount: true,
        lateFeeAmount: true,
        isEstimated: true,
        estimatedForPeriod: true,
        issuanceDate: true,
        dueDate: true,
        status: true,
        meter: {
          select: {
            meterNumber: true,
            serialNumber: true,
          },
        },
        company: {
          select: {
            name: true,
            email: true,
            phone: true,
            address: true,
            city: true,
            province: true,
            taxId: true,
            logo: true,
            bankName: true,
            bankAccount: true,
            bankCode: true,
            bankAccounts: true,
            acceptCash: true,
            acceptCard: true,
            acceptBankTransfer: true,
            acceptEmola: true,
            acceptMpesa: true,
            emolaNumber: true,
            mpesaNumber: true,
            emolaNumbers: true,
            mpesaNumbers: true,
          },
        },
      },
    });

    if (!invoice) {
      return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
    }
    if (invoice.companyId !== companyId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }
    if (invoice.status === "CANCELED") {
      return NextResponse.json(
        { error: "Esta factura foi cancelada e não pode ser descarregada." },
        { status: 409 },
      );
    }

    const [payments, currentMeterReading, previousMeterReading] = await Promise.all([
      prisma.payment.findMany({
        where: { invoiceId },
        select: { amount: true },
      }),
      invoice.isEstimated
        ? Promise.resolve(null)
        : prisma.meterReading.findFirst({
            where: {
              meterId: invoice.meterId,
              reading: invoice.currentReading,
              readingDate: { lte: invoice.issuanceDate },
            },
            orderBy: { readingDate: "desc" },
            select: { readingDate: true },
          }),
      invoice.isEstimated
        ? Promise.resolve(null)
        : prisma.meterReading.findFirst({
            where: {
              meterId: invoice.meterId,
              reading: invoice.previousReading,
              readingDate: { lt: invoice.issuanceDate },
            },
            orderBy: { readingDate: "desc" },
            select: { readingDate: true },
          }),
    ]);

    const consumption = Number(invoice.consumption);
    const billedConsumption = Number(invoice.billedConsumption);
    const reconciledEstimateTotal = invoice.reconciledEstimates.reduce(
      (sum, reconciliation) =>
        sum + Number(reconciliation.estimatedConsumption),
      0,
    );
    const previousReading = Number(invoice.previousReading);
    const currentReading = Number(invoice.currentReading);
    const baseCharge = Number(invoice.baseCharge);
    const unitPrice = Number(invoice.unitPrice);
    const totalAmount = Number(invoice.totalAmount);
    const lateFeeAmount = Number(invoice.lateFeeAmount);
    const totalDue = totalAmount + lateFeeAmount;
    const totalPaid = payments.reduce((sum, payment) => sum + Number(payment.amount), 0);
    const remainingAmount = Math.max(0, totalDue - totalPaid);
    if (invoice.status === "PAID" || remainingAmount <= 0) {
      return NextResponse.json(
        { error: "Esta factura já foi paga e não pode ser descarregada." },
        { status: 409 },
      );
    }
    const waterAmount = Math.max(0, totalAmount - baseCharge);
    const billedUnits = billedConsumption;
    const formatter = new Intl.NumberFormat("pt-MZ", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    const formatMoney = (amount: number) => formatter.format(amount);
    const formatQuantity = (amount: number) =>
      new Intl.NumberFormat("pt-MZ", { maximumFractionDigits: 2 }).format(amount);
    const formatDate = (date: Date) =>
      date.toLocaleDateString("pt-MZ", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        timeZone: "Africa/Maputo",
      });
    const periodDate = invoice.estimatedForPeriod ?? invoice.issuanceDate;
    const monthYear = new Intl.DateTimeFormat("pt-MZ", {
      month: "2-digit",
      year: "numeric",
      timeZone: "Africa/Maputo",
    })
      .format(periodDate)
      .replace("/", ".");
    const consumptionPeriod = invoice.isEstimated
      ? `Estimado · ${monthYear}`
      : `${formatDate(previousMeterReading?.readingDate ?? invoice.issuanceDate)} / ${formatDate(
          currentMeterReading?.readingDate ?? invoice.issuanceDate,
        )}`;
    const reconciliationMarkup =
      !invoice.isEstimated &&
      (reconciledEstimateTotal > 0 ||
        Number(invoice.consumptionCreditApplied) > 0 ||
        Number(invoice.consumptionCreditRemaining) > 0)
        ? `
          <section class="reconciliation-panel">
            <h2 class="section-title">ACERTO DE ESTIMATIVAS</h2>
            <div>Consumo real medido: <b>${escapeHtml(formatQuantity(consumption))} m³</b></div>
            <div>Consumo estimado já facturado: <b>${escapeHtml(formatQuantity(reconciledEstimateTotal))} m³</b></div>
            <div>Estimativa descontada nesta factura: <b>${escapeHtml(formatQuantity(Number(invoice.estimatedConsumptionApplied)))} m³</b></div>
            <div>Crédito anterior aplicado: <b>${escapeHtml(formatQuantity(Number(invoice.consumptionCreditApplied)))} m³</b></div>
            <div>Consumo cobrado nesta factura: <b>${escapeHtml(formatQuantity(billedConsumption))} m³</b></div>
            <div>Crédito a transportar para a próxima leitura real: <b>${escapeHtml(formatQuantity(Number(invoice.consumptionCreditRemaining)))} m³</b></div>
            ${
              invoice.reconciledEstimates.length
                ? `<ul>${invoice.reconciledEstimates
                    .map(
                      ({ estimatedInvoice, estimatedConsumption }) =>
                        `<li>Factura estimada ${escapeHtml(estimatedInvoice.invoiceNumber)}${
                          estimatedInvoice.estimatedForPeriod
                            ? ` (${escapeHtml(formatDate(estimatedInvoice.estimatedForPeriod))})`
                            : ""
                        }: ${escapeHtml(formatQuantity(Number(estimatedConsumption)))} m³</li>`,
                    )
                    .join("")}</ul>`
                : ""
            }
          </section>`
        : "";
    const companyAddress = [
      invoice.company.address,
      invoice.company.city,
      invoice.company.province,
    ]
      .filter(Boolean)
      .join(" · ");
    const bankAccounts = normalizeBankAccounts(invoice.company.bankAccounts);
    if (
      bankAccounts.length === 0 &&
      (invoice.company.bankName || invoice.company.bankAccount || invoice.company.bankCode)
    ) {
      bankAccounts.push({
        bankName: invoice.company.bankName ?? "",
        bankAccount: invoice.company.bankAccount ?? "",
        bankCode: invoice.company.bankCode ?? "",
      });
    }
    const emolaNumbers = normalizePaymentNumbers(
      invoice.company.emolaNumbers,
      invoice.company.emolaNumber,
    );
    const mpesaNumbers = normalizePaymentNumbers(
      invoice.company.mpesaNumbers,
      invoice.company.mpesaNumber,
    );
    const paymentMethods = [
      invoice.company.acceptCash ? "Dinheiro" : null,
      invoice.company.acceptCard ? "Cartão" : null,
      invoice.company.acceptBankTransfer ? "Transferência bancária" : null,
      invoice.company.acceptEmola
        ? `e-Mola${emolaNumbers.length ? `: ${emolaNumbers.join(", ")}` : ""}`
        : null,
      invoice.company.acceptMpesa
        ? `M-Pesa${mpesaNumbers.length ? `: ${mpesaNumbers.join(", ")}` : ""}`
        : null,
    ].filter((method): method is string => method !== null);
    const logoSource = getSafeImageSource(invoice.company.logo);
    const companyLogo = logoSource
      ? `<img class="company-logo" src="${escapeHtml(logoSource)}" alt="Logótipo de ${escapeHtml(invoice.company.name)}">`
      : "";
    const companyDetails = [
      companyAddress,
      invoice.company.phone ? `Tel. ${invoice.company.phone}` : null,
      invoice.company.email,
      invoice.company.taxId ? `NUIT: ${invoice.company.taxId}` : null,
    ]
      .filter(Boolean)
      .map((detail) => `<div>${escapeHtml(detail)}</div>`)
      .join("");
    const paymentMethodText = paymentMethods.length
      ? paymentMethods
          .map((method) => `<span>${escapeHtml(method)}</span>`)
          .join("")
      : "Consulte a empresa para conhecer os meios de pagamento disponíveis.";
    const hasBankDetails = invoice.company.acceptBankTransfer && bankAccounts.length > 0;
    const bankDetails = hasBankDetails
      ? `
          <div class="bank-panel">
            <div class="panel-heading">DADOS PARA TRANSFERÊNCIA</div>
            ${bankAccounts.map((account) => `
              <div class="bank-row">
                <span><b>Banco</b>${escapeHtml(account.bankName)}</span>
                <span><b>Conta</b>${escapeHtml(account.bankAccount)}</span>
                <span><b>Código</b>${escapeHtml(account.bankCode)}</span>
              </div>`).join("")}
          </div>`
      : "";
    const invoiceItemsMarkup =
      format === "thermal"
        ? `
          <div class="thermal-items">
            <article class="thermal-item">
              <strong>Consumo cobrado nesta factura</strong>
              <span>Quantidade: ${escapeHtml(formatQuantity(billedUnits))} m³ · Valor unitário: ${escapeHtml(formatMoney(unitPrice))} MT</span>
              <strong>Total: ${escapeHtml(formatMoney(waterAmount))} MT</strong>
            </article>
            <article class="thermal-item">
              <strong>Encargo mínimo</strong>
              <span>Quantidade: 1 · Valor unitário: ${escapeHtml(formatMoney(baseCharge))} MT</span>
              <strong>Total: ${escapeHtml(formatMoney(baseCharge))} MT</strong>
            </article>
          </div>`
        : `
          <table class="items-table">
            <thead>
              <tr>
                <th>Descrição</th>
                <th>Quantidade</th>
                <th>Valor unitário</th>
                <th>Valor total</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Consumo cobrado nesta factura</td>
                <td>${escapeHtml(formatQuantity(billedUnits))} m³</td>
                <td>${escapeHtml(formatMoney(unitPrice))} MT</td>
                <td>${escapeHtml(formatMoney(waterAmount))} MT</td>
              </tr>
              <tr>
                <td>Encargo mínimo</td>
                <td>1</td>
                <td>${escapeHtml(formatMoney(baseCharge))} MT</td>
                <td>${escapeHtml(formatMoney(baseCharge))} MT</td>
              </tr>
            </tbody>
          </table>`;

    const html = `
      <!DOCTYPE html>
      <html lang="pt">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>Factura ${escapeHtml(invoice.invoiceNumber)}</title>
        <style>
          @page { size: ${format === "thermal" ? "58mm auto" : "A4 portrait"}; margin: 0; }
          * { box-sizing: border-box; }
          html, body { margin: 0; padding: 0; }
          body {
            background: #e8e8e8;
            color: #151515;
            font-family: Arial, Helvetica, sans-serif;
            font-size: ${format === "thermal" ? "9px" : "8px"};
            line-height: 1.3;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          .sheet {
            width: ${format === "thermal" ? "58mm" : "210mm"};
            min-height: ${format === "thermal" ? "0" : "297mm"};
            margin: 12px auto;
            padding: ${format === "thermal" ? "4mm" : "10mm"};
            background: #fff;
            display: flex;
            flex-direction: column;
            gap: 3mm;
          }
          .header {
            display: grid;
            grid-template-columns: minmax(0, 1fr) 40mm;
            gap: 4mm;
            min-height: 27mm;
            border-bottom: 1px solid #222;
            padding-bottom: 3mm;
          }
          .company-brand { display: flex; align-items: flex-start; gap: 3mm; min-width: 0; }
          .company-logo { width: 25mm; max-height: 17mm; object-fit: contain; }
          .company-name { font-size: 11px; font-weight: 700; margin: 0 0 1.5mm; }
          .company-details { color: #444; font-size: 7px; line-height: 1.35; }
          .document-title { text-align: right; }
          .document-title h1 { margin: 0; font-size: 19px; line-height: 1; letter-spacing: .3px; }
          .invoice-code {
            display: inline-block;
            margin-top: 5mm;
            border: 1px solid #222;
            border-radius: 2mm;
            padding: 2mm 3mm;
            font-size: 9px;
            font-weight: 700;
            overflow-wrap: anywhere;
          }
          .estimated { margin-top: 1.5mm; color: #555; font-size: 7px; font-weight: 700; }
          .upper-grid { display: grid; grid-template-columns: 39% 1fr; gap: 3mm; }
          .summary-panel, .client-panel, .meta-cell, .data-card, .reading-card, .note-panel, .bank-panel {
            border: 1px solid #333;
            border-radius: 3mm;
            overflow: hidden;
          }
          .summary-table { width: 100%; border-collapse: collapse; font-size: 7px; }
          .summary-table th { background: #e4e4e4; text-align: left; padding: 1.5mm; }
          .summary-table td { padding: 1.2mm 1.5mm; }
          .summary-table td:not(:first-child), .summary-table th:not(:first-child) { text-align: right; }
          .summary-balance { border-top: 1px solid #bbb; font-weight: 700; }
          .location { margin-top: 2.5mm; overflow-wrap: anywhere; }
          .section-label { margin-bottom: 1mm; font-size: 7px; font-weight: 700; }
          .location-copy { font-size: 7px; }
          .client-panel { padding: 2.5mm; min-height: 19mm; }
          .client-name { margin-bottom: 1mm; font-size: 9px; font-weight: 700; }
          .client-address { color: #444; overflow-wrap: anywhere; }
          .meta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 1.5mm; margin-top: 1.5mm; }
          .meta-cell { padding: 1.5mm; text-align: center; }
          .meta-cell span { display: block; color: #444; font-size: 6px; text-transform: uppercase; }
          .meta-cell strong { display: block; margin-top: .5mm; font-size: 7.5px; }
          .section-title { margin: 0 0 1.5mm; font-size: 8px; font-weight: 700; }
          .installation-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 1.5mm; }
          .data-card { padding: 1.5mm 1mm; background: #e8e8e8; text-align: center; overflow-wrap: anywhere; }
          .data-card span { display: block; font-size: 6px; font-weight: 700; }
          .data-card strong { display: block; margin-top: .5mm; font-size: 7px; font-weight: 400; }
          .reading-heading { display: flex; justify-content: space-between; margin-bottom: 1.5mm; }
          .reading-grid { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 1.5mm; }
          .reading-card { min-height: 13mm; padding: 1.5mm; background: #e8e8e8; text-align: center; }
          .reading-card span { display: block; font-size: 6px; font-weight: 700; }
          .reading-card strong { display: block; margin-top: 1mm; font-size: 8px; }
          .reconciliation-panel { border: 1px solid #333; border-radius: 3mm; padding: 2mm; font-size: 6.5px; line-height: 1.45; }
          .reconciliation-panel .section-title { margin-bottom: 1mm; }
          .reconciliation-panel ul { margin: 1mm 0 0; padding-left: 4mm; }
          .items-wrap { border: 1px solid #333; border-radius: 3mm; overflow: hidden; }
          .items-table { width: 100%; border-collapse: collapse; font-size: 7px; }
          .items-table th { background: #e4e4e4; padding: 2mm 1.5mm; font-size: 8px; text-align: left; }
          .items-table td { padding: 1.5mm; vertical-align: top; }
          .items-table th:not(:first-child), .items-table td:not(:first-child) { text-align: right; white-space: nowrap; }
          .amount-area { display: grid; grid-template-columns: minmax(0, 1fr) 55mm; gap: 3mm; padding: 2mm 1.5mm; align-items: end; }
          .payment-note { color: #444; font-size: 6px; }
          .totals { display: grid; grid-template-columns: 1fr auto; gap: 1mm 4mm; font-size: 7px; }
          .totals .grand-total { border-top: 1px solid #777; margin-top: 1mm; padding-top: 1.5mm; font-size: 8px; font-weight: 700; }
          .totals .balance { font-size: 8px; font-weight: 700; }
          .bottom-note { border: 1px solid #333; border-radius: 3mm; background: #e8e8e8; padding: 2mm; font-size: 6.5px; }
          .footer-grid { display: grid; grid-template-columns: 37% 1fr; gap: 2mm; margin-top: auto; }
          .channels-panel { border: 1px solid #333; border-radius: 3mm; overflow: hidden; }
          .panel-heading { background: #e4e4e4; padding: 1.5mm; text-align: center; font-size: 7px; font-weight: 700; }
          .channels-content { display: flex; flex-wrap: wrap; gap: 1mm 2mm; padding: 2mm; font-size: 6.5px; }
          .channels-content span { white-space: nowrap; }
          .bank-row { display: grid; grid-template-columns: 1fr 1.2fr 1fr; gap: 1mm; padding: 2mm; font-size: 6.5px; overflow-wrap: anywhere; }
          .bank-row span { text-align: center; }
          .bank-row b { display: block; margin-bottom: 1mm; }
          .bank-empty { padding: 2mm; text-align: center; color: #555; font-size: 6.5px; }
          .footer { margin-top: 1mm; color: #555; text-align: center; font-size: 6px; }
          @media print {
            body { background: #fff; }
            .sheet { width: ${format === "thermal" ? "58mm" : "210mm"}; min-height: ${format === "thermal" ? "0" : "297mm"}; margin: 0; }
          }
          @media screen and (max-width: 600px) {
            .sheet { width: 100%; min-height: 100vh; margin: 0; padding: 5mm; }
          }
          .thermal { gap: 2mm; }
          .thermal .header { grid-template-columns: 1fr; gap: 2mm; min-height: 0; text-align: center; }
          .thermal .company-brand { flex-direction: column; align-items: center; }
          .thermal .company-logo { width: auto; max-width: 32mm; max-height: 16mm; }
          .thermal .company-name { font-size: 12px; }
          .thermal .company-details { font-size: 7px; }
          .thermal .document-title { text-align: center; }
          .thermal .document-title h1 { font-size: 17px; }
          .thermal .invoice-code { margin-top: 2mm; padding: 1mm 2mm; font-size: 8px; }
          .thermal .upper-grid, .thermal .footer-grid { grid-template-columns: 1fr; gap: 2mm; }
          .thermal .client-panel { min-height: 0; }
          .thermal .meta-grid, .thermal .installation-grid { grid-template-columns: 1fr 1fr; }
          .thermal .reading-grid { grid-template-columns: 1fr; }
          .thermal .amount-area { grid-template-columns: 1fr; gap: 2mm; }
          .thermal-item { display: grid; gap: 1mm; padding: 2mm 1.5mm; border-bottom: 1px solid #bbb; font-size: 7px; overflow-wrap: anywhere; }
          .thermal-item:last-child { border-bottom: 0; }
          .thermal-item span { color: #444; }
          .thermal .totals { gap: 1mm 2mm; font-size: 7px; }
          .thermal .bottom-note, .thermal .reconciliation-panel { font-size: 7px; }
          .thermal .bank-row { grid-template-columns: 1fr; }
        </style>
      </head>
      <body>
        <main class="sheet${format === "thermal" ? " thermal" : ""}">
          <header class="header">
            <div class="company-brand">
              ${companyLogo}
              <div>
                <div class="company-name">${escapeHtml(invoice.company.name)}</div>
                <div class="company-details">${companyDetails}</div>
              </div>
            </div>
            <div class="document-title">
              <h1>FACTURA</h1>
              <div class="invoice-code">${escapeHtml(invoice.invoiceNumber)}</div>
              ${invoice.isEstimated ? '<div class="estimated">FACTURA DE CONSUMO ESTIMADO</div>' : ""}
            </div>
          </header>

          <section class="upper-grid">
            <div>
              <div class="summary-panel">
                <table class="summary-table">
                  <thead>
                    <tr><th>Mês/Ano</th><th>Valor da factura</th><th>Saldo</th></tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>${escapeHtml(monthYear)}</td>
                      <td>${escapeHtml(formatMoney(totalDue))}</td>
                      <td>${escapeHtml(formatMoney(remainingAmount))}</td>
                    </tr>
                    <tr class="summary-balance">
                      <td colspan="2">Saldo</td>
                      <td>${escapeHtml(formatMoney(remainingAmount))}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div class="location">
                <div class="section-label">LOCAL DO ABASTECIMENTO</div>
                <div class="location-copy">${escapeHtml(invoice.contract.client.address)}</div>
                <div class="location-copy">UNIDADE DE LEITURA · ${escapeHtml(invoice.meter?.meterNumber)}</div>
              </div>
            </div>

            <div>
              <div class="client-panel">
                <div class="client-name">${escapeHtml(invoice.contract.client.name)}</div>
                <div class="client-address">${escapeHtml(invoice.contract.client.address)}</div>
              </div>
              <div class="meta-grid">
                <div class="meta-cell">
                  <span>Factura</span>
                  <strong>${escapeHtml(invoice.invoiceNumber)}</strong>
                </div>
                <div class="meta-cell">
                  <span>Data de emissão</span>
                  <strong>${escapeHtml(formatDate(invoice.issuanceDate))}</strong>
                </div>
                <div class="meta-cell">
                  <span>Período de consumo</span>
                  <strong>${escapeHtml(consumptionPeriod)}</strong>
                </div>
                <div class="meta-cell">
                  <span>Prazo de pagamento</span>
                  <strong>${escapeHtml(formatDate(invoice.dueDate))}</strong>
                </div>
              </div>
            </div>
          </section>

          <section>
            <h2 class="section-title">DETALHES DA INSTALAÇÃO</h2>
            <div class="installation-grid">
              <div class="data-card">
                <span>CLIENTE</span>
                <strong>${escapeHtml(invoice.contract.client.name)}</strong>
              </div>
              <div class="data-card">
                <span>CONTRATO</span>
                <strong>${escapeHtml(invoice.contract.contractNumber)}</strong>
              </div>
              <div class="data-card">
                <span>CONTADOR</span>
                <strong>${escapeHtml(invoice.meter?.meterNumber)}</strong>
              </div>
              <div class="data-card">
                <span>N.º DE SÉRIE</span>
                <strong>${escapeHtml(invoice.meter?.serialNumber)}</strong>
              </div>
            </div>
          </section>

          <section>
            <div class="reading-heading">
              <h2 class="section-title">LEITURAS</h2>
              <strong>${invoice.isEstimated ? "ESTIMADO" : "REAL"}</strong>
            </div>
            <div class="reading-grid">
              <div class="reading-card">
                <span>ANTERIOR · ${escapeHtml(
                  invoice.isEstimated
                    ? "—"
                    : formatDate(previousMeterReading?.readingDate ?? invoice.issuanceDate),
                )}</span>
                <strong>${invoice.isEstimated ? "—" : escapeHtml(formatQuantity(previousReading))}</strong>
              </div>
              <div class="reading-card">
                <span>ACTUAL · ${escapeHtml(
                  invoice.isEstimated
                    ? "—"
                    : formatDate(currentMeterReading?.readingDate ?? invoice.issuanceDate),
                )}</span>
                <strong>${invoice.isEstimated ? "—" : escapeHtml(formatQuantity(currentReading))}</strong>
              </div>
              <div class="reading-card">
                <span>${invoice.isEstimated ? "CONSUMO ESTIMADO" : "CONSUMO REAL MEDIDO"}</span>
                <strong>${escapeHtml(formatQuantity(consumption))} m³</strong>
              </div>
            </div>
          </section>
          ${reconciliationMarkup}

          <section class="items-wrap">
            ${invoiceItemsMarkup}
            <div class="amount-area">
              <div class="payment-note">
                ${invoice.company.acceptBankTransfer
                  ? "Nas transferências bancárias, indique o número da factura e guarde o comprovativo."
                  : "Guarde esta factura até à confirmação do pagamento."}
              </div>
              <div class="totals">
                <span>SUBTOTAL</span><span>${escapeHtml(formatMoney(totalAmount))} MT</span>
                <span>MULTA</span><span>${escapeHtml(formatMoney(lateFeeAmount))} MT</span>
                <span class="grand-total">TOTAL DA FACTURA</span>
                <span class="grand-total">${escapeHtml(formatMoney(totalDue))} MT</span>
                <span>TOTAL PAGO</span><span>${escapeHtml(formatMoney(totalPaid))} MT</span>
                <span class="balance">SALDO A PAGAR</span>
                <span class="balance">${escapeHtml(formatMoney(remainingAmount))} MT</span>
              </div>
            </div>
          </section>

          <div class="bottom-note">
            Caro cliente, pague até ao prazo indicado para evitar encargos adicionais.
            ${invoice.company.email
              ? `Para esclarecimentos, contacte ${escapeHtml(invoice.company.email)}.`
              : ""}
          </div>

          <footer class="footer-grid">
            <div class="channels-panel">
              <div class="panel-heading">MEIOS DE PAGAMENTO</div>
              <div class="channels-content">${paymentMethodText}</div>
            </div>
            ${
              bankDetails ||
              `<div class="bank-panel"><div class="panel-heading">DADOS BANCÁRIOS</div><div class="bank-empty">${
                invoice.company.acceptBankTransfer
                  ? "Dados bancários ainda não configurados."
                  : "Transferência bancária não disponível."
              }</div></div>`
            }
          </footer>
          <div class="footer">${escapeHtml(invoice.company.name)} · Factura ${escapeHtml(invoice.invoiceNumber)}</div>
        </main>
      </body>
      </html>
    `;

    const safeInvoiceNumber = invoice.invoiceNumber.replace(/[^a-zA-Z0-9._-]/g, "_");
    return new NextResponse(html, {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Disposition": `inline; filename="Factura_${safeInvoiceNumber}.html"`,
      },
    });
  } catch (error) {
    console.error("Error generating invoice PDF:", error);
    return NextResponse.json(
      { error: "Failed to generate invoice PDF" },
      { status: 500 },
    );
  }
}
