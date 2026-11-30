import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { deleteCompanyIfContactCorrectionExpired } from "@/lib/company-contact-compliance";
import {
  isValidMozambiquePhone,
  isValidMozambiqueTaxId,
} from "@/lib/mozambique-contact";

function isAuthorized(request: Request, secret: string) {
  const authorization = request.headers.get("authorization");
  const token = authorization?.replace(/^Bearer\s+/i, "");
  if (!token) return false;

  const expected = Buffer.from(secret);
  const received = Buffer.from(token);
  return received.length === expected.length && timingSafeEqual(received, expected);
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.error("CRON_SECRET is not configured");
    return NextResponse.json(
      { error: "Company contact expiration job is not configured." },
      { status: 503 },
    );
  }
  if (!isAuthorized(request, secret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const now = new Date();
  const uncheckedCompanies = await prisma.company.findMany({
    where: { contactInvalidSince: null },
    select: { id: true, taxId: true, phone: true },
  });
  for (const company of uncheckedCompanies) {
    if (
      !isValidMozambiqueTaxId(company.taxId) ||
      !isValidMozambiquePhone(company.phone)
    ) {
      await prisma.company.updateMany({
        where: { id: company.id, contactInvalidSince: null },
        data: { contactInvalidSince: now },
      });
    }
  }

  const cutoff = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000);
  const companies = await prisma.company.findMany({
    where: { contactInvalidSince: { lte: cutoff } },
    select: { id: true },
  });

  let deletedCompanies = 0;
  let failures = 0;
  for (const { id } of companies) {
    try {
      if (await deleteCompanyIfContactCorrectionExpired(id)) {
        deletedCompanies += 1;
      }
    } catch (error) {
      failures += 1;
      console.error(`Erro ao eliminar a empresa ${id} após prazo de correcção:`, error);
    }
  }

  return NextResponse.json({ deletedCompanies, failures });
}
