import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";
import { subscriptionWriteGuard } from "@/lib/subscription";
import { getRequestCompanyId, hasCompanyRoleAccess } from "@/lib/super-admin-company";
import { isSuperAdminEmail } from "@/lib/super-admin";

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

    // Criar utilizador com Better Auth
    const result = await auth.api.signUpEmail({
      body: {
        email: body.email,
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
      where: { email: body.email },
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

    await prisma.user.delete({
      where: { id: targetUser.id },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[v0] Error deleting user:", error);
    return NextResponse.json(
      { error: "Failed to delete user" },
      { status: 500 }
    );
  }
}
