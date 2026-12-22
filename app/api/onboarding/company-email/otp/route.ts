import { randomBytes, randomUUID, createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isValidEmail, normalizeEmail } from "@/lib/email";
import { sendOtpEmail } from "@/lib/mail";

function otpHash(value: string) {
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
  if (!isValidEmail(email)) {
    return NextResponse.json(
      { error: "Introduza um endereço de e-mail válido para a empresa." },
      { status: 400 },
    );
  }

  const duplicateCompany = await prisma.company.findFirst({
    where: {
      email: { equals: email, mode: "insensitive" },
    },
    select: { id: true },
  });
  if (duplicateCompany) {
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { companyId: true },
    });
    if (duplicateCompany.id !== user?.companyId) {
      return NextResponse.json(
        { error: "Este e-mail já está associado a outra empresa." },
        { status: 409 },
      );
    }
  }

  const otp = String(randomBytes(3).readUIntBE(0, 3) % 1000000).padStart(6, "0");
  const now = new Date();
  const identifier = `company-email-otp:${session.user.id}:${email}`;

  await prisma.verification.deleteMany({
    where: {
      identifier: { startsWith: `company-email-otp:${session.user.id}:` },
    },
  });
  await prisma.verification.create({
    data: {
      id: randomUUID(),
      identifier,
      value: otpHash(otp),
      expiresAt: new Date(now.getTime() + 10 * 60 * 1000),
    },
  });

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { name: true },
  });
  await sendOtpEmail({
    to: email,
    customerName: user?.name ?? "Responsável da empresa",
    code: otp,
    expiresInMinutes: 10,
  });

  return NextResponse.json({ ok: true });
}
