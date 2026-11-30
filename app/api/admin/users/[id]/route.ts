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
    // params agora é uma Promise → precisamos usar await
    const { id } = await context.params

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

    const { name, email, role } = body

    // Validação opcional
    if (!name || !email || !role) {
      return NextResponse.json(
        { error: "Missing required fields" },
        { status: 400 }
      )
    }

    const existingUser = await prisma.user.findFirst({ where: { id, companyId }, select: { id: true } })
    if (!existingUser) return NextResponse.json({ error: "User not found" }, { status: 404 })

    const user = await prisma.user.update({
      where: { id: existingUser.id },
      data: { name, email, role }, // PUT = atualiza tudo
    })

    return NextResponse.json({ user })
  } catch (error: any) {
    console.error("Error updating user:", error)

    if (error.code === "P2025") {
      return NextResponse.json(
        { error: "User not found" },
        { status: 404 }
      )
    }

    return NextResponse.json(
      { error: "Failed to update user" },
      { status: 500 }
    )
  }
}
