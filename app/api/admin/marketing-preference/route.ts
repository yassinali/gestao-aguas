import { auth } from "@/lib/auth";
import { isSuperAdminEmail } from "@/lib/super-admin";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

function canManagePreference(user: {
  email?: string | null;
  role?: string | null;
  companyId?: string | null;
}) {
  return (
    user.role === "ADMIN" &&
    Boolean(user.companyId) &&
    !isSuperAdminEmail(user.email)
  );
}

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!canManagePreference(session.user)) {
    return NextResponse.json({ canManage: false, optedIn: false });
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { marketingEmailOptIn: true },
  });

  if (!user) {
    return NextResponse.json({ error: "Utilizador não encontrado." }, { status: 404 });
  }

  return NextResponse.json({
    canManage: true,
    optedIn: user.marketingEmailOptIn,
  });
}

export async function PUT(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!canManagePreference(session.user)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  }

  if (
    typeof body !== "object" ||
    body === null ||
    !("optedIn" in body) ||
    typeof body.optedIn !== "boolean"
  ) {
    return NextResponse.json({ error: "Preferência inválida." }, { status: 400 });
  }

  const currentUser = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { emailVerified: true },
  });
  if (!currentUser) {
    return NextResponse.json({ error: "Utilizador não encontrado." }, { status: 404 });
  }
  if (body.optedIn && !currentUser.emailVerified) {
    return NextResponse.json(
      { error: "Confirme o seu endereço de e-mail antes de aderir." },
      { status: 400 },
    );
  }

  const updatedUser = await prisma.user.update({
    where: { id: session.user.id },
    data: body.optedIn
      ? {
          marketingEmailOptIn: true,
          marketingEmailOptInAt: new Date(),
          marketingEmailOptOutAt: null,
        }
      : {
          marketingEmailOptIn: false,
          marketingEmailOptOutAt: new Date(),
        },
    select: { marketingEmailOptIn: true },
  });

  return NextResponse.json({ optedIn: updatedUser.marketingEmailOptIn });
}
