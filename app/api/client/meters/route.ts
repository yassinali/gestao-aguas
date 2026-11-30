import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { NextResponse } from "next/server"
import { getRequestCompanyId, hasCompanyRoleAccess } from "@/lib/super-admin-company"
import { isSuperAdminEmail } from "@/lib/super-admin"

export async function GET(request: Request) {
  try {
    const session = await auth.api.getSession({
      headers: request.headers,
    })

    if (!session || !hasCompanyRoleAccess(session.user, ["ADMIN"]))  {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const companyId = getRequestCompanyId(request, session.user)
    if (!companyId) return NextResponse.json({ error: "Seleccione uma empresa." }, { status: 400 })
    const isSuperAdmin = isSuperAdminEmail(session.user.email)

    const meters = await prisma.meter.findMany({
      where: {
        contract:{
          client: {
          ...(isSuperAdmin ? { companyId } : { createdById: session.user.id }),
        },
        }
      },
      select: {
        id: true,
        meterNumber: true,
        serialNumber: true,
        status: true,
        lastReading: true,
        lastReadingDate: true,
        installationDate: true,
      },
      orderBy: {
        meterNumber: "asc",
      },
    })
    

    return NextResponse.json({ meters })
  } catch (error) {
    console.error("Error fetching meters:", error)
    return NextResponse.json({ error: "Failed to fetch meters" }, { status: 500 })
  }
}
