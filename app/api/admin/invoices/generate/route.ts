import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { Decimal } from "@prisma/client/runtime/library"
import { NextResponse } from "next/server"
import { subscriptionWriteGuard } from "@/lib/subscription"
import { getRequestCompanyId, hasCompanyRoleAccess } from "@/lib/super-admin-company"
import { isSuperAdminEmail } from "@/lib/super-admin"
import { nextInvoiceNumber } from "@/lib/invoice-number"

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
  //  if (reading.isInitialReading) {
  //     return NextResponse.json(
  //       { error: "Uma primeira leitura é apenas um valor-base e não pode gerar factura." },
  //       { status: 409 },
  //     )
  //   } 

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
    const consumption = readingValue.minus(previousValue)
    const totalAmount = Decimal.max(consumption, minCubicMeters)
  .mul(unitPrice)
  .add(baseCharge)

    // Gera invoice
    const invoice = await prisma.$transaction(async (transaction) => {
      const invoiceNumber = await nextInvoiceNumber(transaction, companyId);
      return transaction.invoice.create({
        data: {
          companyId,
          contractId: reading.contractId,
          meterId: reading.meterId,
          invoiceNumber,
          previousReading: previousValue,
          currentReading: readingValue,
          consumption,
          baseCharge,
          unitPrice,
          totalAmount,
          dueDate: new Date(new Date().setDate(new Date().getDate() + 15)),
          issuedById: session.user.id,
        },
      });
    })

    return NextResponse.json({ invoice })
  } catch (error) {
    console.error("Failed to generate invoice:", error)
    return NextResponse.json({ error: "Failed to generate invoice" }, { status: 500 })
  }
}
