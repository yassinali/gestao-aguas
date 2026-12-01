import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { Prisma } from "@prisma/client"
import { NextResponse, NextRequest } from "next/server"
import { subscriptionWriteGuard } from "@/lib/subscription"
import { getRequestCompanyId, hasCompanyRoleAccess } from "@/lib/super-admin-company"
import { isSuperAdminEmail } from "@/lib/super-admin"
import { isValidEmail, normalizeEmail } from "@/lib/email";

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

    const { name, role } = body
    const email = normalizeEmail(body.email)

    // Validação opcional
    if (!name || !email || !role) {
      return NextResponse.json(
        { error: "Missing required fields" },
        { status: 400 }
      )
    }
    if (!isValidEmail(email)) {
      return NextResponse.json({ error: "Introduza um endereço de e-mail válido." }, { status: 400 })
    }

    const updateResult = await prisma.$transaction(
      async (transaction) => {
        const existingUser = await transaction.user.findFirst({
          where: { id, companyId },
          select: { id: true, email: true, role: true },
        })
        if (!existingUser) return { error: "User not found", status: 404 }

        const isEditingOwnAccount = existingUser.id === session.user.id
        if (email !== normalizeEmail(existingUser.email)) {
          return {
            error: "O endereço de e-mail do utilizador não pode ser alterado.",
            status: 403,
          }
        }

        if (isEditingOwnAccount && role !== existingUser.role) {
          return {
            error: "Na sua própria conta, só pode alterar o nome.",
            status: 403,
          }
        }

        if (existingUser.role === "ADMIN" && role !== "ADMIN") {
          const adminCount = await transaction.user.count({
            where: { companyId, role: "ADMIN" },
          })
          if (adminCount <= 1) {
            return {
              error: "Não é possível remover o último administrador da empresa.",
              status: 409,
            }
          }
        }

        const user = await transaction.user.update({
          where: { id: existingUser.id },
          data: isEditingOwnAccount ? { name } : { name, role },
        })
        return { user }
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
    )

    if ("error" in updateResult) {
      return NextResponse.json(
        { error: updateResult.error },
        { status: updateResult.status }
      )
    }

    return NextResponse.json({ user: updateResult.user })
  } catch (error: any) {
    console.error("Error updating user:", error)

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2034"
    ) {
      return NextResponse.json(
        { error: "A lista de administradores foi alterada. Tente novamente." },
        { status: 409 }
      )
    }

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
