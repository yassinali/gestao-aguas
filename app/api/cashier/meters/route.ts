import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { NextResponse } from "next/server"
import { getRequestCompanyId, hasCompanyRoleAccess } from "@/lib/super-admin-company"

export async function GET(request: Request) {
  try {
    const session = await auth.api.getSession({
      headers: request.headers,
    })

    if (!session || !hasCompanyRoleAccess(session.user, ["CASHIER", "ADMIN"])) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const companyId = getRequestCompanyId(request, session.user)
    if (!companyId) return NextResponse.json({ error: "Seleccione uma empresa." }, { status: 400 })

    const meters = await prisma.meter.findMany({
      where: {
        companyId,
        status: "ACTIVE",
      },
      select: {
        id: true,
        meterNumber: true,
        lastReading: true,
        lastReadingDate: true,
        contract: {
          select: {
            client: {
              select: { name: true },
            },
          },
        },
      },
      orderBy: {
        meterNumber: "asc",
      },
    })

    const formattedMeters = meters.map(({ contract, ...meter }) => ({
      ...meter,
      clientName: contract.client.name,
    }))

    return NextResponse.json({ meters: formattedMeters })
  } catch (error) {
    console.error("[v0] Error fetching meters:", error)
    return NextResponse.json({ error: "Failed to fetch meters" }, { status: 500 })
  }
}
