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

export async function GET(request: Request) {
  try {
    const session = await auth.api.getSession({
      headers: request.headers,
    });

    if (!session || !hasCompanyRoleAccess(session.user, ["CASHIER", "ADMIN"])) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }
    const companyId = getRequestCompanyId(request, session.user)
    if (!companyId) return NextResponse.json({ error: "Seleccione uma empresa." }, { status: 400 })

    const invoices = await prisma.invoice.findMany({
      where: {
        companyId,
      },
      select: {
        id: true,
        invoiceNumber: true,
        consumption: true,
        billedConsumption: true,
        estimatedConsumptionApplied: true,
        consumptionCreditApplied: true,
        consumptionCreditRemaining: true,
        totalAmount: true,
        lateFeeAmount: true,
        isEstimated: true,
        status: true,
        issuanceDate: true,
        dueDate: true,
        contract: {
          select: {
            client: {
              select: { name: true, phone: true },
            },
          },
        },
      },
      orderBy: {
        issuanceDate: "desc",
      },
    })

    const formattedInvoices = invoices.map(({ contract, ...invoice }) => ({
      ...invoice,
      totalAmount: invoice.totalAmount.plus(invoice.lateFeeAmount),
      clientName: contract.client.name,
      clientPhone: contract.client.phone,
    }))

    return NextResponse.json({ invoices: formattedInvoices })
  } catch (error) {
    console.error("[v0] Error fetching invoices:", error)
    return NextResponse.json({ error: "Failed to fetch invoices" }, { status: 500 })
  }
}

export async function POST(request: Request) {
  try {
    const session = await auth.api.getSession({
      headers: request.headers,
    })

    if (!session || !hasCompanyRoleAccess(session.user, ["CASHIER", "ADMIN"])) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const companyId = getRequestCompanyId(request, session.user)
    if (!companyId) return NextResponse.json({ error: "Seleccione uma empresa." }, { status: 400 })
    const isSuperAdmin = isSuperAdminEmail(session.user.email)
    const subscriptionError = await subscriptionWriteGuard(companyId, isSuperAdmin)
    if (subscriptionError) return subscriptionError

    const body = await request.json()

    // Validation
    if (!body.readingId) {
      return NextResponse.json({ error: "readingId is required" }, { status: 400 })
    }

    // Get company pricing
    const company = await prisma.company.findUnique({
      where: { id: companyId },
      select: {
        minimumCharge: true,
        minimumCubicMeters: true,
        pricePerCubicMeter: true,
        billingDay: true,
        billingDueDay: true,
        billingDueNextMonth: true,
      },
    })

    if (!company) {
      return NextResponse.json({ error: "Company not found" }, { status: 404 })
    }

    // Get the meter reading
    const reading = await prisma.meterReading.findUnique({
      where: { id: body.readingId },
      include: {
        contract: { include: { client: true } },
      },
    })

    if (!reading) {
      return NextResponse.json({ error: "Reading not found" }, { status: 404 })
    }

    // Verify ownership
    if (reading.companyId !== companyId) {
      return NextResponse.json({ error: "Unauthorized - reading not in your company" }, { status: 403 })
    }
    // Check if invoice already exists for this reading
    const existingInvoice = await prisma.invoice.findFirst({
      where: {
        companyId,
        meterId: reading.meterId,
        previousReading: reading.previousReading,
        currentReading: reading.reading,
        consumption: reading.consumption,
        issuanceDate: { gte: reading.readingDate },
        isEstimated: false,
        status: { not: "CANCELED" },
      },
      select: { id: true, invoiceNumber: true },
    })

    if (existingInvoice) {
      return NextResponse.json(
        {
          error: `A leitura já tem a factura ${existingInvoice.invoiceNumber}.`,
        },
        { status: 409 },
      )
    }

    const invoice = await prisma.$transaction(async (transaction) => {
      const reconciliation = await reconcileInvoiceConsumption(
        transaction,
        reading,
      );
      const consumption = reconciliation.measuredConsumption;
      const billedConsumption = reconciliation.billedConsumption;
      let totalAmount: Decimal;

      if (billedConsumption.lte(company.minimumCubicMeters)) {
        totalAmount = company.minimumCharge;
      } else {
        totalAmount = company.minimumCharge.plus(
          billedConsumption
            .minus(company.minimumCubicMeters)
            .times(company.pricePerCubicMeter),
        );
      }

      const invoiceNumber = await nextInvoiceNumber(transaction, companyId);
      const createdInvoice = await transaction.invoice.create({
        data: {
          companyId,
          invoiceNumber,
          contractId: reading.contractId,
          meterId: reading.meterId,
          previousReading: reading.previousReading,
          currentReading: reading.reading,
          consumption,
          billedConsumption,
          estimatedConsumptionApplied:
            reconciliation.estimatedConsumptionApplied,
          consumptionCreditApplied: reconciliation.consumptionCreditApplied,
          consumptionCreditRemaining:
            reconciliation.consumptionCreditRemaining,
          baseCharge: company.minimumCharge,
          unitPrice: company.pricePerCubicMeter,
          totalAmount,
          issuedById: session.user.id,
          dueDate: getInvoiceDueDate(company, new Date(), 30),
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

    console.log(`[v0] Invoice created: ${invoice.invoiceNumber} for client ${reading.contract.clientId}`)

    return NextResponse.json({ invoice }, { status: 201 })
  } catch (error) {
    console.error("[v0] Error creating invoice:", error)
    return NextResponse.json({ error: "Failed to create invoice" }, { status: 500 })
  }
}
