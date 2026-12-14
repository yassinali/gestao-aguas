import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { sendSubscriptionFeedbackEmail } from "@/lib/mail";

interface RouteContext {
  params: Promise<{ token: string }>;
}

function feedbackPageUrl(request: Request, token: string, error?: string) {
  const url = new URL(`/feedback/${token}`, request.url);
  if (error) url.searchParams.set("error", error);
  return NextResponse.redirect(url, 303);
}

export async function POST(request: Request, context: RouteContext) {
  const { token } = await context.params;
  if (!/^[a-f0-9]{64}$/.test(token)) {
    return NextResponse.json({ error: "Convite inválido." }, { status: 404 });
  }

  try {
    let feedback = await prisma.companySubscriptionFeedbackRequest.findUnique({
      where: { token },
    });
    if (!feedback) {
      return NextResponse.json({ error: "Convite inválido ou expirado." }, { status: 404 });
    }

    if (feedback.emailSentAt) {
      return feedbackPageUrl(request, token);
    }

    if (!feedback.submittedAt) {
      const formData = await request.formData();
      const ratingValue = formData.get("rating");
      const responseValue = formData.get("response");
      const rating = typeof ratingValue === "string" ? Number(ratingValue) : NaN;
      const response =
        typeof responseValue === "string" ? responseValue.trim() : "";
      if (
        !Number.isInteger(rating) ||
        rating < 1 ||
        rating > 5 ||
        response.length < 5 ||
        response.length > 5000
      ) {
        return feedbackPageUrl(request, token, "validation");
      }

      await prisma.companySubscriptionFeedbackRequest.updateMany({
        where: { id: feedback.id, submittedAt: null },
        data: { rating, response, submittedAt: new Date() },
      });
      feedback = await prisma.companySubscriptionFeedbackRequest.findUnique({
        where: { token },
      });
      if (!feedback) {
        return NextResponse.json(
          { error: "O convite já não está disponível." },
          { status: 404 },
        );
      }
    }

    if (
      feedback.rating === null ||
      feedback.response === null ||
      feedback.submittedAt === null
    ) {
      throw new Error("A opinião submetida não ficou guardada correctamente.");
    }

    const idempotencyKey = createHash("sha256")
      .update(`subscription-feedback:${feedback.id}`)
      .digest("hex");
    await sendSubscriptionFeedbackEmail({
      companyName: feedback.companyName,
      recipientName: feedback.recipientName,
      recipientEmail: feedback.recipientEmail,
      planType: feedback.planType,
      planExpiresAt: feedback.planExpiresAt,
      rating: feedback.rating,
      response: feedback.response,
      idempotencyKey,
    });

    await prisma.companySubscriptionFeedbackRequest.updateMany({
      where: { id: feedback.id, emailSentAt: null },
      data: { emailSentAt: new Date() },
    });

    return feedbackPageUrl(request, token);
  } catch (error) {
    console.error("Falha ao encaminhar opinião de subscrição:", error);
    return feedbackPageUrl(request, token, "retry");
  }
}
