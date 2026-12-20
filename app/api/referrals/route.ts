import { auth } from "@/lib/auth";
import { getReferralDashboard } from "@/lib/referrals";
import { PLAN_DURATION_DAYS } from "@/lib/subscription";
import { getTrialDurationDays } from "@/lib/plan-pricing";
import { NextResponse } from "next/server";
import { getRequestCompanyId, hasCompanyRoleAccess } from "@/lib/super-admin-company";

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });

  if (!session) {
    return NextResponse.json({ error: "Inicie sessão para continuar." }, { status: 401 });
  }

  if (!hasCompanyRoleAccess(session.user, ["ADMIN"])) {
    return NextResponse.json({ error: "Apenas o administrador da empresa pode consultar as referências." }, { status: 403 });
  }

  const companyId = getRequestCompanyId(request, session.user);
  if (!companyId) return NextResponse.json({ error: "Seleccione uma empresa." }, { status: 400 });

  const dashboard = await getReferralDashboard(companyId);
  if (!dashboard) {
    return NextResponse.json({ error: "Empresa não encontrada." }, { status: 404 });
  }

  return NextResponse.json({
    ...dashboard,
    trialDurationDays: await getTrialDurationDays(),
    planDurationDays: PLAN_DURATION_DAYS,
  });
}
