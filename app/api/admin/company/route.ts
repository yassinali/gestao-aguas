import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { Decimal } from "@prisma/client/runtime/library"
import { NextResponse } from "next/server"
import { subscriptionWriteGuard } from "@/lib/subscription"
import { getRequestCompanyId, hasCompanyRoleAccess } from "@/lib/super-admin-company"
import { isSuperAdminEmail } from "@/lib/super-admin"
import { isValidEmail, normalizeEmail } from "@/lib/email"
import {
  DUPLICATE_COMPANY_EMAIL_ERROR,
  isDuplicateCompanyEmailError,
} from "@/lib/company-email"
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
    const currentCompany = await prisma.company.findUnique({
      where: { id: companyId },
      select: {
        taxId: true,
        phone: true,
        contactInvalidSince: true,
        acceptBankTransfer: true,
        bankName: true,
        bankAccount: true,
      },
    })
    const hasInvalidCurrentContact = Boolean(
      currentCompany &&
        (!isValidMozambiqueTaxId(currentCompany.taxId) ||
          !isValidMozambiquePhone(currentCompany.phone)),
    )
    const preservedInvalidContact =
      hasInvalidCurrentContact &&
        currentCompany &&
        body.taxId === currentCompany.taxId &&
        body.phone === currentCompany.phone
        ? currentCompany
        : null
    const unchangedInvalidContact = Boolean(preservedInvalidContact)

    // Validation
    if (!body.name || !body.taxId || !body.email || !body.phone) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 })
    }
    const email = normalizeEmail(body.email)
    if (!isValidEmail(email)) {
      return NextResponse.json({ error: "Introduza um endereço de e-mail válido para a empresa." }, { status: 400 })
    }
    const duplicateCompany = await prisma.company.findFirst({
      where: {
        id: { not: companyId },
        email: { equals: email, mode: "insensitive" },
      },
      select: { id: true },
    })
    if (duplicateCompany) {
      return NextResponse.json(
        { error: DUPLICATE_COMPANY_EMAIL_ERROR, code: "COMPANY_EMAIL_ALREADY_EXISTS" },
        { status: 409 },
      )
    }
    if (unchangedInvalidContact && !isSuperAdmin) {
      return NextResponse.json(
        {
          error: "Corrija o NUIT e o telefone da empresa antes de continuar.",
          code: "CONTACT_CORRECTION_REQUIRED",
        },
        { status: 403 },
      )
    }
    if (!unchangedInvalidContact && !isValidMozambiqueTaxId(body.taxId)) {
      return NextResponse.json({ error: MOZAMBIQUE_TAX_ID_ERROR }, { status: 400 })
    }
    if (!unchangedInvalidContact && !isValidMozambiquePhone(body.phone)) {
      return NextResponse.json({ error: MOZAMBIQUE_PHONE_ERROR }, { status: 400 })
    }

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

    const bankTransferSettingsChanged =
      currentCompany &&
      (body.acceptBankTransfer !== currentCompany.acceptBankTransfer ||
        body.bankName !== currentCompany.bankName ||
        body.bankAccount !== currentCompany.bankAccount)
    if (
      bankTransferSettingsChanged &&
      body.acceptBankTransfer &&
      (!body.bankName || !body.bankAccount)
    ) {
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
        taxId: preservedInvalidContact ? preservedInvalidContact.taxId : body.taxId.trim(),
        email,
        phone: preservedInvalidContact ? preservedInvalidContact.phone : body.phone.trim(),
        contactInvalidSince: preservedInvalidContact
          ? preservedInvalidContact.contactInvalidSince
          : null,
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
    if (isDuplicateCompanyEmailError(error)) {
      return NextResponse.json(
        { error: DUPLICATE_COMPANY_EMAIL_ERROR, code: "COMPANY_EMAIL_ALREADY_EXISTS" },
        { status: 409 },
      )
    }
    console.error("Error updating company:", error)
    return NextResponse.json({ error: "Failed to update company" }, { status: 500 })
  }
}
