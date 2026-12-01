import { auth } from "@/lib/auth";
import { getAuthOtpSettings } from "@/lib/auth-otp-settings";
import { isSuperAdminEmail } from "@/lib/super-admin";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

type OtpSettingsInput = {
  loginOtpRequired: boolean;
  registrationOtpRequired: boolean;
};

function isOtpSettingsInput(value: unknown): value is OtpSettingsInput {
  if (typeof value !== "object" || value === null) return false;
  const settings = value as Record<string, unknown>;
  return (
    typeof settings.loginOtpRequired === "boolean" &&
    typeof settings.registrationOtpRequired === "boolean"
  );
}

export async function GET() {
  try {
    const settings = await getAuthOtpSettings();
    return NextResponse.json(settings, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("Falha ao carregar as configurações OTP:", error);
    return NextResponse.json(
      { error: "Não foi possível carregar as configurações de autenticação." },
      { status: 500 },
    );
  }
}

export async function PUT(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session || !isSuperAdminEmail(session.user.email)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }

  if (!isOtpSettingsInput(body)) {
    return NextResponse.json({ error: "Seleccione as opções OTP válidas." }, { status: 400 });
  }

  try {
    const settings = await prisma.authOtpSettings.upsert({
      where: { id: "global" },
      update: {
        loginOtpRequired: body.loginOtpRequired,
        registrationOtpRequired: body.registrationOtpRequired,
      },
      create: {
        id: "global",
        loginOtpRequired: body.loginOtpRequired,
        registrationOtpRequired: body.registrationOtpRequired,
      },
      select: {
        loginOtpRequired: true,
        registrationOtpRequired: true,
      },
    });

    return NextResponse.json(settings, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("Falha ao guardar as configurações OTP:", error);
    return NextResponse.json(
      { error: "Não foi possível guardar as configurações de autenticação." },
      { status: 500 },
    );
  }
}
