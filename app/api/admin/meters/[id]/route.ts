import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { NextResponse, NextRequest } from "next/server"
import { subscriptionWriteGuard } from "@/lib/subscription"
import { getRequestCompanyId, hasCompanyRoleAccess } from "@/lib/super-admin-company"
import { isSuperAdminEmail } from "@/lib/super-admin"

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params // 👈 Agora é assíncrono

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
    const { status } = body

    if (!status || !["ACTIVE", "DAMAGED", "REPLACED", "INACTIVE"].includes(status)) {
      return NextResponse.json({ error: "Invalid status" }, { status: 400 })
    }

    const existingMeter = await prisma.meter.findFirst({ where: { id, companyId }, select: { id: true } })
    if (!existingMeter) return NextResponse.json({ error: "Meter not found" }, { status: 404 })

    const meter = await prisma.meter.update({
      where: { id: existingMeter.id },
      data: {
        status,
        ...(status === "ACTIVE" && { cutConfirmedAt: null }),
      },
    })

    return NextResponse.json({ meter })
  } catch (error) {
    console.error("Error updating meter:", error)
    return NextResponse.json({ error: "Failed to update meter" }, { status: 500 })
  }
}
