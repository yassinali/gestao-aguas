import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { Decimal } from "@prisma/client/runtime/library"
import { NextResponse } from "next/server"
import { subscriptionWriteGuard } from "@/lib/subscription"
import { getRequestCompanyId, hasCompanyRoleAccess } from "@/lib/super-admin-company"
import { isSuperAdminEmail } from "@/lib/super-admin"
import { isValidEmail, normalizeEmail } from "@/lib/email"

export async function GET(request: Request) {
  try {
    const session = await auth.api.getSession({
      headers: request.headers,
    });

    if (!session || !hasCompanyRoleAccess(session.user, ["ADMIN", "CASHIER"])) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const companyId = getRequestCompanyId(request, session.user);
    if (!companyId) return NextResponse.json({ error: "Seleccione uma empresa." }, { status: 400 });

    // Buscar company
    const company = await prisma.company.findUnique({
      where: { id: companyId },
    });

    if (!company) {
      return NextResponse.json({ error: "Company not found" }, { status: 404 });
    }

    // Somar receita apenas das faturas pagas
    const paidInvoices = await prisma.invoice.findMany({
      where: {
        companyId: company.id,
        status: "PAID",
      },
      select: {
        totalAmount: true,
        lateFeeAmount: true,
      },
    });

    const totalPaidRevenue = paidInvoices.reduce(
      (sum, inv) => sum + Number(inv.totalAmount) + Number(inv.lateFeeAmount),
      0
    );

    const { referralCode, referredByCompanyId, ...companyDetails } = company;
    return NextResponse.json({ company: { ...companyDetails, totalPaidRevenue } });
  } catch (error) {
    console.error("Error fetching company:", error);
    return NextResponse.json({ error: "Failed to fetch company" }, { status: 500 });
  }
}


export async function PUT(request: Request) {
  try {
    const session = await auth.api.getSession({
      headers: request.headers,
    })

    if (!session || !hasCompanyRoleAccess(session.user, ["ADMIN"])) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const companyId = getRequestCompanyId(request, session.user)
    if (!companyId) return NextResponse.json({ error: "Seleccione uma empresa." }, { status: 400 })
    const isSuperAdmin = isSuperAdminEmail(session.user.email)

    const subscriptionError = await subscriptionWriteGuard(companyId, isSuperAdmin)
    if (subscriptionError) return subscriptionError

    const body = await request.json()

    // Validation
    if (!body.name || !body.taxId || !body.email || !body.phone) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 })
    }
    const email = normalizeEmail(body.email)
    if (!isValidEmail(email)) {
      return NextResponse.json({ error: "Introduza um endereço de e-mail válido para a empresa." }, { status: 400 })
    }

    if (body.acceptBankTransfer && (!body.bankName || !body.bankAccount)) {
      return NextResponse.json({ error: "Bank details required for bank transfers" }, { status: 400 })
    }

    const billingDay = Number(body.billingDay)
    const estimatedInvoiceSampleSize = Number(body.estimatedInvoiceSampleSize)
    const lateFeePercentage = Number(body.lateFeePercentage)
    if (
      !Number.isInteger(billingDay) ||
      billingDay < 1 ||
      billingDay > 28 ||
      typeof body.enableEstimatedInvoices !== "boolean" ||
      ![3, 4].includes(estimatedInvoiceSampleSize) ||
      !Number.isFinite(lateFeePercentage) ||
      lateFeePercentage < 0 ||
      lateFeePercentage > 100
    ) {
      return NextResponse.json(
        { error: "Invalid billing or late fee settings" },
        { status: 400 }
      )
    }

    const company = await prisma.company.update({
      where: { id: companyId },
      data: {
        name: body.name,
        taxId: body.taxId,
        email,
        phone: body.phone,
        address: body.address,
        city: body.city,
        province: body.province,
        minimumCharge: new Decimal(body.minimumCharge),
        minimumCubicMeters: body.minimumCubicMeters,
        pricePerCubicMeter: new Decimal(body.pricePerCubicMeter),
        enableEstimatedInvoices: body.enableEstimatedInvoices === true,
        billingDay,
        estimatedInvoiceSampleSize,
        lateFeePercentage: new Decimal(lateFeePercentage),
        acceptCash: body.acceptCash,
        acceptCard: body.acceptCard,
        acceptBankTransfer: body.acceptBankTransfer,
        acceptEmola: body.acceptEmola,
        acceptMpesa: body.acceptMpesa,
        bankName: body.bankName || null,
        bankAccount: body.bankAccount || null,
        bankCode: body.bankCode || null,
      },
    })

    return NextResponse.json({ company })
  } catch (error) {
    console.error("Error updating company:", error)
    return NextResponse.json({ error: "Failed to update company" }, { status: 500 })
  }
}
