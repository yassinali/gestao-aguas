import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";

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
    return NextResponse.json({ error: "Ticket image cleanup is not configured." }, { status: 503 });
  }

  if (!isAuthorized(request, secret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const cutoff = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000);
  const expiredTickets = await prisma.supportTicket.findMany({
    where: { status: "CLOSED", closedAt: { lte: cutoff } },
    select: { id: true },
  });

  if (expiredTickets.length === 0) {
    return NextResponse.json({ deletedImages: 0 });
  }

  const deleted = await prisma.ticketAttachment.deleteMany({
    where: {
      message: { is: { ticketId: { in: expiredTickets.map((ticket) => ticket.id) } } },
    },
  });

  return NextResponse.json({ deletedImages: deleted.count });
}
