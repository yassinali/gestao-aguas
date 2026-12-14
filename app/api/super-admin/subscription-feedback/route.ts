import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isSuperAdminEmail } from "@/lib/super-admin";
import { NextResponse } from "next/server";

const PAGE_SIZE = 10;

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session || !isSuperAdminEmail(session.user.email)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const requestedPage = Number(searchParams.get("page") ?? 1);
  const page =
    Number.isSafeInteger(requestedPage) && requestedPage > 0
      ? requestedPage
      : 1;
  const where = { submittedAt: { not: null } };
  const totalCount = await prisma.companySubscriptionFeedbackRequest.count({
    where,
  });
  const totalPages = Math.ceil(totalCount / PAGE_SIZE);
  const currentPage = Math.min(page, Math.max(totalPages, 1));
  const feedback = await prisma.companySubscriptionFeedbackRequest.findMany({
    where,
    orderBy: [
      { submittedAt: "desc" },
      { createdAt: "desc" },
      { id: "desc" },
    ],
    skip: (currentPage - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
    select: {
      id: true,
      companyId: true,
      companyName: true,
      recipientEmail: true,
      recipientName: true,
      planType: true,
      planExpiresAt: true,
      rating: true,
      response: true,
      submittedAt: true,
      emailSentAt: true,
      createdAt: true,
    },
  });

  return NextResponse.json(
    {
      feedback,
      pagination: {
        currentPage,
        pageSize: PAGE_SIZE,
        totalCount,
        totalPages,
      },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
