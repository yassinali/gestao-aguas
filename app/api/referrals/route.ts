import { auth } from "@/lib/auth";
import { getReferralDashboard } from "@/lib/referrals";
import { NextResponse } from "next/server";

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });

  if (!session) {
    return NextResponse.json({ error: "Inicie sessão para continuar." }, { status: 401 });
  }

  if (session.user.role !== "ADMIN" || !session.user.companyId) {
    return NextResponse.json({ error: "Apenas o administrador da empresa pode consultar as referências." }, { status: 403 });
  }

  const dashboard = await getReferralDashboard(session.user.companyId);
  if (!dashboard) {
    return NextResponse.json({ error: "Empresa não encontrada." }, { status: 404 });
  }

  return NextResponse.json(dashboard);
}
