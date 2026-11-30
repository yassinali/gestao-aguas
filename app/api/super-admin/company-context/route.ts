import { auth } from "@/lib/auth";
import { isSuperAdminEmail } from "@/lib/super-admin";
import { SUPER_ADMIN_COMPANY_COOKIE } from "@/lib/super-admin-company";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session || !isSuperAdminEmail(session.user.email)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  const companies = await prisma.company.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });
  const selectedCompanyId = request.headers
    .get("cookie")
    ?.split(";")
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith(`${SUPER_ADMIN_COMPANY_COOKIE}=`))
    ?.slice(SUPER_ADMIN_COMPANY_COOKIE.length + 1);

  return NextResponse.json(
    {
      companies,
      selectedCompanyId: companies.some((company) => company.id === selectedCompanyId)
        ? selectedCompanyId
        : null,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session || !isSuperAdminEmail(session.user.email)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  const body = await request.json();
  if (typeof body?.companyId !== "string" || !body.companyId) {
    return NextResponse.json({ error: "Seleccione uma empresa." }, { status: 400 });
  }

  const company = await prisma.company.findUnique({
    where: { id: body.companyId },
    select: { id: true, name: true },
  });
  if (!company) return NextResponse.json({ error: "Empresa não encontrada." }, { status: 404 });

  const response = NextResponse.json({ company });
  response.cookies.set(SUPER_ADMIN_COMPANY_COOKIE, company.id, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 30 * 24 * 60 * 60,
  });
  return response;
}
