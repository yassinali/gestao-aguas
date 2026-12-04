import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Decimal } from "@prisma/client/runtime/library";
import { NextResponse } from "next/server";
import { subscriptionWriteGuard } from "@/lib/subscription";
import { getRequestCompanyId, hasCompanyRoleAccess } from "@/lib/super-admin-company";
import { isSuperAdminEmail } from "@/lib/super-admin";
import { nextInvoiceNumber } from "@/lib/invoice-number";
import { reconcileInvoiceConsumption } from "@/lib/invoice-reconciliation";
import { getInvoiceDueDate } from "@/lib/billing";

export async function POST(request: Request) {
  try {
    const session = await auth.api.getSession({ headers: request.headers });

    if (!session || !hasCompanyRoleAccess(session.user, ["CASHIER", "ADMIN"])) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const companyId = getRequestCompanyId(request, session.user);
    if (!companyId) return NextResponse.json({ error: "Seleccione uma empresa." }, { status: 400 });
    const isSuperAdmin = isSuperAdminEmail(session.user.email);
    const subscriptionError = await subscriptionWriteGuard(companyId, isSuperAdmin);
    if (subscriptionError) return subscriptionError;

    const body = await request.json();
    const { meterId, reading, previousReading, notes } = body;

    console.log("Received data:", body);

    if (
      !meterId ||
      reading === undefined ||
      previousReading === undefined
    ) {
      return NextResponse.json(
        { error: "Missing required fields" },
        { status: 400 }
      );
    }

    const readingDecimal = new Decimal(reading);
    const previousDecimal = new Decimal(previousReading);
    const consumption = readingDecimal.minus(previousDecimal);

    if (consumption.lt(0)) {
      return NextResponse.json(
        { error: "Reading cannot be less than previous reading" },
        { status: 400 }
      );
    }

    const meter = await prisma.meter.findUnique({
      where: { id: meterId },
      select: {
        contractId: true,
        companyId: true,
      },
    });

    if (!meter) {
      return NextResponse.json({ error: "Meter not found" }, { status: 404 });
    }

    if (meter.companyId !== companyId) {
      return NextResponse.json(
        { error: "Unauthorized meter access" },
        { status: 403 }
      );
    }

    // Criar o MeterReading
    const meterReading = await prisma.meterReading.create({
      data: {
        meterId,
        contractId: meter.contractId, 
        companyId,
        reading: readingDecimal,
        previousReading: previousDecimal,
        consumption,
        recordedById: session.user.id,
        notes: notes || null,
      },
    });

    // Busca dados da empresa para calcular invoice
    const company = await prisma.company.findUnique({
      where: { id: companyId },
    });

    if (!company) {
      return NextResponse.json({ error: "Company not found" }, { status: 404 });
    }

    const baseCharge = new Decimal(company.minimumCharge);
    const unitPrice = new Decimal(company.pricePerCubicMeter);
    const minCubicMeters = new Decimal(company.minimumCubicMeters);
    // Cria a invoice diretamente
    const invoice = await prisma.$transaction(async (transaction) => {
      const reconciliation = await reconcileInvoiceConsumption(
        transaction,
        meterReading,
      );
      const billedConsumption = reconciliation.billedConsumption;
      const totalAmount = Decimal.max(billedConsumption, minCubicMeters)
        .mul(unitPrice)
        .add(baseCharge);
      const invoiceNumber = await nextInvoiceNumber(transaction, companyId);
      const createdInvoice = await transaction.invoice.create({
        data: {
          companyId,
          contractId: meterReading.contractId,
          meterId,
          invoiceNumber,
          previousReading: previousDecimal,
          currentReading: readingDecimal,
          consumption: reconciliation.measuredConsumption,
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
              ? `Acerto de estimativas: consumo medido ${reconciliation.measuredConsumption.toString()} m³; consumo facturado ${billedConsumption.toString()} m³.`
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
    });

    // Atualiza último reading do medidor
    await prisma.meter.update({
      where: { id: meterId },
      data: {
        lastReading: readingDecimal,
        lastReadingDate: new Date(),
      },
    });

    return NextResponse.json({ meterReading, invoice }, { status: 201 });
  } catch (error) {
    console.error("Error creating meter reading and invoice:", error);
    return NextResponse.json(
      { error: "Failed to create meter reading and invoice" },
      { status: 500 }
    );
  }
}
