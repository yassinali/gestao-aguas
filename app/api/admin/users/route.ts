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
        createdAt: true,
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    return NextResponse.json({ users });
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

    const userHasRelation = await prisma.log.count({
      where: { userId: userId },
    })

    if (userHasRelation > 0) {
      return NextResponse.json(
        { error: "Cannot delete user with existing relations" },
        { status: 400 }
      );
    }

    const deletion = await prisma.$transaction(
      async (transaction) => {
        const currentTarget = await transaction.user.findFirst({
          where: { id: targetUser.id, companyId },
          select: { id: true, role: true },
        });
        if (!currentTarget) {
          return {
            error: "Utilizador não encontrado nesta empresa.",
            status: 404,
          };
        }

        if (currentTarget.role === "ADMIN") {
          const adminCount = await transaction.user.count({
            where: { companyId, role: "ADMIN" },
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
