import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { Decimal } from "@prisma/client/runtime/library"
import { NextResponse } from "next/server"
import { subscriptionWriteGuard } from "@/lib/subscription"
import { getRequestCompanyId, hasCompanyRoleAccess } from "@/lib/super-admin-company"
import { isSuperAdminEmail } from "@/lib/super-admin"
import { isValidEmail, normalizeEmail } from "@/lib/email"
import {
  MOZAMBIQUE_PHONE_ERROR,
  MOZAMBIQUE_TAX_ID_ERROR,
  isValidMozambiquePhone,
  isValidMozambiqueTaxId,
} from "@/lib/mozambique-contact"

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

    const body = await request.json()

    // Validation
    if (!body.name || !body.taxId || !body.email || !body.phone) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 })
    }
    const email = normalizeEmail(body.email)
    if (!isValidEmail(email)) {
      return NextResponse.json({ error: "Introduza um endereço de e-mail válido para a empresa." }, { status: 400 })
    }
    if (!isValidMozambiqueTaxId(body.taxId)) {
      return NextResponse.json({ error: MOZAMBIQUE_TAX_ID_ERROR }, { status: 400 })
    }
    if (!isValidMozambiquePhone(body.phone)) {
      return NextResponse.json({ error: MOZAMBIQUE_PHONE_ERROR }, { status: 400 })
    }

    const currentCompany = await prisma.company.findUnique({
      where: { id: companyId },
      select: { taxId: true, phone: true, contactInvalidSince: true },
    })
    const isCorrectingContact = Boolean(
      currentCompany &&
        (currentCompany.contactInvalidSince ||
          !isValidMozambiqueTaxId(currentCompany.taxId) ||
          !isValidMozambiquePhone(currentCompany.phone)),
    )
    const subscriptionError = await subscriptionWriteGuard(companyId, isSuperAdmin, true)
    if (subscriptionError && !isCorrectingContact) return subscriptionError

    if (subscriptionError && isCorrectingContact) {
      const company = await prisma.company.update({
        where: { id: companyId },
        data: {
          taxId: body.taxId.trim(),
          phone: body.phone.trim(),
          contactInvalidSince: null,
        },
      })
      return NextResponse.json({ company, contactOnly: true })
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
        taxId: body.taxId.trim(),
        email,
        phone: body.phone.trim(),
        contactInvalidSince: null,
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
