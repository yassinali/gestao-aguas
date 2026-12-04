import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { Decimal } from "@prisma/client/runtime/library"
import { NextResponse } from "next/server"
import { subscriptionWriteGuard } from "@/lib/subscription"
import { getRequestCompanyId, hasCompanyRoleAccess } from "@/lib/super-admin-company"
import { isSuperAdminEmail } from "@/lib/super-admin"
import { nextInvoiceNumber } from "@/lib/invoice-number"
import { reconcileInvoiceConsumption } from "@/lib/invoice-reconciliation"
import { getInvoiceDueDate } from "@/lib/billing"

export async function POST(request: Request) {
  try {
    const session = await auth.api.getSession({ headers: request.headers })

    if (!session || !hasCompanyRoleAccess(session.user, ["ADMIN"])) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const companyId = getRequestCompanyId(request, session.user)
    if (!companyId) return NextResponse.json({ error: "Seleccione uma empresa." }, { status: 400 })
    const isSuperAdmin = isSuperAdminEmail(session.user.email)
    const subscriptionError = await subscriptionWriteGuard(companyId, isSuperAdmin)
    if (subscriptionError) return subscriptionError

    const body = await request.json()
    const { meterReadingId } = body

    if (!meterReadingId) {
      return NextResponse.json({ error: "Missing meterReadingId" }, { status: 400 })
    }

    // Busca a leitura para gerar a factura associada ao mesmo contrato.
    const reading = await prisma.meterReading.findUnique({
      where: { id: meterReadingId },
    });

    if (!reading) {
      return NextResponse.json({ error: "Meter reading not found" }, { status: 404 })
    }
    if (reading.companyId !== companyId) {
      return NextResponse.json({ error: "Leitura não pertence à empresa seleccionada." }, { status: 403 })
    }
    // Busca dados da empresa para calcular cobrança
    const company = await prisma.company.findUnique({
      where: { id: companyId },
    })

    if (!company) {
      return NextResponse.json({ error: "Company not found" }, { status: 404 })
    }

    // Converte valores para Decimal
    const readingValue = reading.reading           // Decimal
    const previousValue = reading.previousReading // Decimal
    const baseCharge = new Decimal(company.minimumCharge)
    const unitPrice = new Decimal(company.pricePerCubicMeter)
    const minCubicMeters = new Decimal(company.minimumCubicMeters)

    // Calcula consumo e totalAmount usando Decimal
    const invoice = await prisma.$transaction(async (transaction) => {
      const reconciliation = await reconcileInvoiceConsumption(
        transaction,
        reading,
      );
      const consumption = reconciliation.measuredConsumption;
      const billedConsumption = reconciliation.billedConsumption;
      const totalAmount = Decimal.max(billedConsumption, minCubicMeters)
        .mul(unitPrice)
        .add(baseCharge);
      const invoiceNumber = await nextInvoiceNumber(transaction, companyId);
      const createdInvoice = await transaction.invoice.create({
        data: {
          companyId,
          contractId: reading.contractId,
          meterId: reading.meterId,
          invoiceNumber,
          previousReading: previousValue,
          currentReading: readingValue,
          consumption,
          billedConsumption,
          estimatedConsumptionApplied:
            reconciliation.estimatedConsumptionApplied,
          consumptionCreditApplied: reconciliation.consumptionCreditApplied,
          consumptionCreditRemaining:
            reconciliation.consumptionCreditRemaining,
          baseCharge,
          unitPrice,
          totalAmount,
          dueDate: getInvoiceDueDate(company, new Date(), 15),
          issuedById: session.user.id,
          notes:
            reconciliation.estimates.length ||
            reconciliation.consumptionCreditApplied.gt(0) ||
            reconciliation.consumptionCreditRemaining.gt(0)
              ? `Acerto de estimativas: consumo medido ${consumption.toString()} m³; consumo facturado ${billedConsumption.toString()} m³.`
              : undefined,
        },
      });
      if (reconciliation.estimates.length) {
        await transaction.invoiceEstimateReconciliation.createMany({
          data: reconciliation.estimates.map((estimate) => ({
            actualInvoiceId: createdInvoice.id,
            estimatedInvoiceId: estimate.id,
            estimatedConsumption: estimate.billedConsumption,
          })),
        });
      }
      return createdInvoice;
    })

    return NextResponse.json({ invoice })
  } catch (error) {
    console.error("Failed to generate invoice:", error)
    return NextResponse.json({ error: "Failed to generate invoice" }, { status: 500 })
  }
}
