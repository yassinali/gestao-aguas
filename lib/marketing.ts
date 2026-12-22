import { createHmac, timingSafeEqual } from "node:crypto";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";

export type MarketingDraft = {
  subject: string;
  body: string;
};

function getUnsubscribeSecret() {
  const secret =
    process.env.MARKETING_UNSUBSCRIBE_SECRET || process.env.BETTER_AUTH_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error(
      "Configure uma chave aleatória com pelo menos 32 caracteres em MARKETING_UNSUBSCRIBE_SECRET ou BETTER_AUTH_SECRET.",
    );
  }

  return secret;
}

export function createMarketingUnsubscribeToken(userId: string) {
  const signature = createHmac("sha256", getUnsubscribeSecret())
    .update(userId)
    .digest("base64url");
  return `${userId}.${signature}`;
}

export function verifyMarketingUnsubscribeToken(token: string) {
  const separator = token.lastIndexOf(".");
  if (separator <= 0) return null;

  const userId = token.slice(0, separator);
  const suppliedSignature = token.slice(separator + 1);
  if (!userId || !suppliedSignature) return null;

  const expectedSignature = createHmac("sha256", getUnsubscribeSecret())
    .update(userId)
    .digest("base64url");
  const supplied = Buffer.from(suppliedSignature);
  const expected = Buffer.from(expectedSignature);

  return supplied.length === expected.length &&
    timingSafeEqual(supplied, expected)
    ? userId
    : null;
}

export async function createMarketingUnsubscribeKey(userId: string) {
  const key = await prisma.marketingUnsubscribeKey.create({
    data: {
      id: randomUUID(),
      userId,
      expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
    },
    select: { id: true },
  });
  return key.id;
}

export function escapeMarketingHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character];
  });
}

export async function generateMarketingDraft(prompt: string): Promise<MarketingDraft> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    throw new Error("A variável de ambiente OPENROUTER_API_KEY não está configurada.");
  }

  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "HTTP-Referer":
        process.env.NEXT_PUBLIC_BETTER_AUTH_URL || "https://www.aquaflowmz.space",
      "X-Title": "AquaFlow",
    },
    body: JSON.stringify({
      model: process.env.OPENROUTER_MODEL || "particle-ai/particle-1:free",
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content:
            "Escreva e-mails de marketing profissionais em português de Moçambique. Não invente preços, condições, funcionalidades, datas ou promessas que não estejam no pedido. Responda apenas com um objecto JSON com as propriedades subject e body. O body deve ser texto simples, sem HTML nem Markdown.",
        },
        { role: "user", content: prompt },
      ],
      temperature: 0.6,
      max_tokens: 1200,
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(45_000),
  });

  if (!response.ok) {
    console.error("OpenRouter rejeitou a geração do e-mail.", {
      status: response.status,
    });
    throw new Error(
      `OpenRouter não conseguiu gerar o rascunho (HTTP ${response.status}). Verifique a chave, o modelo e o saldo.`,
    );
  }

  const result: unknown = await response.json();
  if (
    typeof result !== "object" ||
    result === null ||
    !("choices" in result) ||
    !Array.isArray(result.choices)
  ) {
    throw new Error("OpenRouter devolveu uma resposta inválida.");
  }

  const firstChoice = result.choices[0];
  if (
    typeof firstChoice !== "object" ||
    firstChoice === null ||
    !("message" in firstChoice) ||
    typeof firstChoice.message !== "object" ||
    firstChoice.message === null ||
    !("content" in firstChoice.message)
  ) {
    throw new Error("OpenRouter devolveu uma resposta sem mensagem.");
  }

  const content = firstChoice.message.content;
  if (typeof content !== "string") {
    throw new Error("OpenRouter devolveu uma resposta sem conteúdo de texto.");
  }

  let draft: unknown;
  try {
    draft = JSON.parse(content);
  } catch {
    throw new Error("OpenRouter devolveu um rascunho num formato inválido.");
  }

  if (
    typeof draft !== "object" ||
    draft === null ||
    !("subject" in draft) ||
    !("body" in draft) ||
    typeof draft.subject !== "string" ||
    typeof draft.body !== "string"
  ) {
    throw new Error("OpenRouter devolveu um rascunho sem assunto ou mensagem.");
  }

  const subject = draft.subject.replace(/[\r\n]+/g, " ").trim().slice(0, 180);
  const body = draft.body.trim().slice(0, 10000);
  if (!subject || !body) {
    throw new Error("OpenRouter devolveu um rascunho vazio.");
  }

  return { subject, body };
}
