import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { subscriptionWriteGuard } from "@/lib/subscription";
import { getRequestCompanyId, hasCompanyRoleAccess } from "@/lib/super-admin-company";
import { isSuperAdminEmail } from "@/lib/super-admin";
import { isValidEmail, normalizeEmail } from "@/lib/email";
import { isStrongPassword, PASSWORD_POLICY_MESSAGE } from "@/lib/password-policy";

export async function GET(request: Request) {
  try {
    const session = await auth.api.getSession({
      headers: request.headers,
    });

    if (!session || !hasCompanyRoleAccess(session.user, ["ADMIN"])) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const companyId = getRequestCompanyId(request, session.user);
    if (!companyId) return NextResponse.json({ error: "Seleccione uma empresa." }, { status: 400 });

    const users = await prisma.user.findMany({
      where: {
        companyId,
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        image: true,
        emailVerified: true,
        isActive: true,
        createdAt: true,
        _count: {
          select: {
            clients: true,
            invoices: true,
            payments: true,
            meterReadings: true,
            metersReplaced: true,
            supportTickets: true,
            ticketMessages: true,
            logs: true,
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    return NextResponse.json({
      users: users.map(({ _count, ...user }) => ({
        ...user,
        hasActivity: Object.values(_count).some((count) => count > 0),
      })),
    });
  } catch (error) {
    console.error("[v0] Error fetching users:", error);
    return NextResponse.json(
      { error: "Failed to fetch users" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const session = await auth.api.getSession({
      headers: request.headers,
    });

    if (!session || !hasCompanyRoleAccess(session.user, ["ADMIN"])) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const companyId = getRequestCompanyId(request, session.user);
    if (!companyId) return NextResponse.json({ error: "Seleccione uma empresa." }, { status: 400 });
    const isSuperAdmin = isSuperAdminEmail(session.user.email);
    const subscriptionError = await subscriptionWriteGuard(companyId, isSuperAdmin);
    if (subscriptionError) return subscriptionError;

    const body = await request.json();
    const email = normalizeEmail(body.email);

    if (!body.name || !email || !body.password) {
      return NextResponse.json({ error: "Preencha todos os campos." }, { status: 400 });
    }
    if (!isValidEmail(email)) {
      return NextResponse.json({ error: "Introduza um endereço de e-mail válido." }, { status: 400 });
    }
    if (typeof body.password !== "string" || !isStrongPassword(body.password)) {
      return NextResponse.json({ error: PASSWORD_POLICY_MESSAGE }, { status: 400 });
    }

    // Criar utilizador com Better Auth
    const result = await auth.api.signUpEmail({
      body: {
        email,
        password: body.password,
        name: body.name,
        companyId,
      },
    });

    if (!result.user) {
      return NextResponse.json(
        { error: "Failed to create user" },
        { status: 400 }
      );
    }

    // Atualizar user no Prisma com role e companyId
    const updatedUser = await prisma.user.update({
      where: { email },
      data: {
        role: body.role,
        companyId,
        emailVerified: true,
      },
    });

    return NextResponse.json({ user: updatedUser }, { status: 201 });
  } catch (error) {
    console.error("Error creating user:", error);
    return NextResponse.json(
      { error: "Failed to create user" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session || !hasCompanyRoleAccess(session.user, ["ADMIN"])) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const companyId = getRequestCompanyId(request, session.user);
    if (!companyId) {
      return NextResponse.json({ error: "Seleccione uma empresa." }, { status: 400 });
    }

    const body = await request.json();
    if (typeof body?.id !== "string" || typeof body?.isActive !== "boolean") {
      return NextResponse.json({ error: "Utilizador ou estado inválido." }, { status: 400 });
    }
    if (body.id === session.user.id && !body.isActive) {
      return NextResponse.json({ error: "Não pode bloquear a sua própria conta." }, { status: 400 });
    }

    const result = await prisma.$transaction(
      async (transaction) => {
        const target = await transaction.user.findFirst({
          where: { id: body.id, companyId },
          select: { id: true, role: true, isActive: true },
        });
        if (!target) return { error: "Utilizador não encontrado nesta empresa.", status: 404 };

        if (target.role === "ADMIN" && target.isActive && !body.isActive) {
          const activeAdminCount = await transaction.user.count({
            where: { companyId, role: "ADMIN", isActive: true },
          });
          if (activeAdminCount <= 1) {
            return {
              error: "Não é possível bloquear o último administrador activo da empresa.",
              status: 409,
            };
          }
        }

        const user = await transaction.user.update({
          where: { id: target.id },
          data: { isActive: body.isActive },
        });
        if (!body.isActive) {
          await transaction.session.deleteMany({ where: { userId: target.id } });
        }
        return { user };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ user: result.user });
  } catch (error) {
    console.error("Erro ao alterar o estado do utilizador:", error);
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2034"
    ) {
      return NextResponse.json(
        { error: "A lista de administradores foi alterada. Tente novamente." },
        { status: 409 },
      );
    }
    return NextResponse.json({ error: "Não foi possível alterar o estado do utilizador." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const session = await auth.api.getSession({
      headers: request.headers,
    });

    if (!session || !hasCompanyRoleAccess(session.user, ["ADMIN"])) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const companyId = getRequestCompanyId(request, session.user);
    if (!companyId) return NextResponse.json({ error: "Seleccione uma empresa." }, { status: 400 });
    const isSuperAdmin = isSuperAdminEmail(session.user.email);
    const subscriptionError = await subscriptionWriteGuard(companyId, isSuperAdmin);
    if (subscriptionError) return subscriptionError;

    const { searchParams } = new URL(request.url);
    const userId = searchParams.get("id");

    if (!userId) {
      return NextResponse.json({ error: "User ID required" }, { status: 400 });
    }

    // Don't allow deleting the admin themselves
    if (userId === session.user.id) {
      return NextResponse.json(
        { error: "Cannot delete your own account" },
        { status: 400 }
      );
    }

    const targetUser = await prisma.user.findFirst({
      where: { id: userId, companyId },
      select: { id: true },
    });
    if (!targetUser) return NextResponse.json({ error: "Utilizador não encontrado nesta empresa." }, { status: 404 });

    const deletion = await prisma.$transaction(
      async (transaction) => {
        const currentTarget = await transaction.user.findFirst({
          where: { id: targetUser.id, companyId },
          select: {
            id: true,
            role: true,
            isActive: true,
            _count: {
              select: {
                clients: true,
                invoices: true,
                payments: true,
                meterReadings: true,
                metersReplaced: true,
                supportTickets: true,
                ticketMessages: true,
                logs: true,
              },
            },
          },
        });
        if (!currentTarget) {
          return {
            error: "Utilizador não encontrado nesta empresa.",
            status: 404,
          };
        }

        if (Object.values(currentTarget._count).some((count) => count > 0)) {
          return {
            error: "Este utilizador tem registos associados. Em vez de eliminar, bloqueie a conta.",
            status: 409,
          };
        }

        if (currentTarget.role === "ADMIN") {
          const adminCount = await transaction.user.count({
            where: { companyId, role: "ADMIN", isActive: true },
          });
          if (adminCount <= 1) {
            return {
              error: "Não é possível eliminar o último administrador da empresa.",
              status: 409,
            };
          }
        }

        await transaction.user.delete({ where: { id: currentTarget.id } });
        return { success: true };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
    );

    if ("error" in deletion) {
      return NextResponse.json(
        { error: deletion.error },
        { status: deletion.status }
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[v0] Error deleting user:", error);
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2034"
    ) {
      return NextResponse.json(
        { error: "A lista de administradores foi alterada. Tente novamente." },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { error: "Failed to delete user" },
      { status: 500 }
    );
  }
}
