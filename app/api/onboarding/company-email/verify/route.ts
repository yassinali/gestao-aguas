import { randomBytes, randomUUID, createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isValidEmail, normalizeEmail } from "@/lib/email";

function hashValue(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.json(
      { error: "Inicie sessão para continuar." },
      { status: 401 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Dados de verificação inválidos." },
      { status: 400 },
    );
  }
  if (!body || typeof body !== "object") {
    return NextResponse.json(
      { error: "Dados de verificação inválidos." },
      { status: 400 },
    );
  }

  const data = body as Record<string, unknown>;
  const email = normalizeEmail(data.email);
  const otp = typeof data.otp === "string" ? data.otp.trim() : "";
  if (!isValidEmail(email) || !/^\d{6}$/.test(otp)) {
    return NextResponse.json(
      { error: "E-mail ou código inválido." },
      { status: 400 },
    );
  }

  const identifier = `company-email-otp:${session.user.id}:${email}`;
  const verification = await prisma.verification.findFirst({
    where: {
      identifier,
      expiresAt: { gt: new Date() },
    },
  });
  if (!verification || verification.value !== hashValue(otp)) {
    return NextResponse.json(
      { error: "Código incorrecto ou expirado." },
      { status: 400 },
    );
  }

  await prisma.verification.deleteMany({ where: { id: verification.id } });

  const ticket = randomBytes(32).toString("base64url");
  await prisma.verification.deleteMany({
    where: {
      identifier: `company-email-verified:${session.user.id}`,
    },
  });
  await prisma.verification.create({
    data: {
      id: randomUUID(),
      identifier: `company-email-verified:${session.user.id}`,
      value: `${hashValue(ticket)}:${email}`,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    },
  });

  return NextResponse.json({ ok: true, ticket });
}
