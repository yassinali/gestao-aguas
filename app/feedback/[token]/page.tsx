import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

interface SubscriptionFeedbackPageProps {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ error?: string }>;
}

export default async function SubscriptionFeedbackPage({
  params,
  searchParams,
}: SubscriptionFeedbackPageProps) {
  const [{ token }, query] = await Promise.all([params, searchParams]);
  const feedbackRequest = /^[a-f0-9]{64}$/.test(token)
    ? await prisma.companySubscriptionFeedbackRequest.findUnique({
        where: { token },
        select: {
          companyName: true,
          recipientName: true,
          planType: true,
          planExpiresAt: true,
          submittedAt: true,
          emailSentAt: true,
        },
      })
    : null;

  const pageShell =
    "mx-auto w-full max-w-2xl rounded-xl border border-slate-200 bg-white p-8 shadow-sm";

  if (!feedbackRequest) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
        <section className={pageShell}>
          <p className="mb-2 text-sm font-bold tracking-widest text-emerald-800">
            AQUAFLOW
          </p>
          <h1 className="text-2xl font-semibold text-slate-900">
            Este convite já não está disponível
          </h1>
          <p className="mt-4 text-slate-600">
            O link pode ter expirado ou a conta associada já ter sido eliminada.
            Se precisar de ajuda, contacte o apoio AquaFlow.
          </p>
        </section>
      </main>
    );
  }

  const planLabel =
    feedbackRequest.planType === "TRIAL"
      ? "Período de teste gratuito"
      : "Plano pago";
  const expiresAt = new Intl.DateTimeFormat("pt-MZ", {
    dateStyle: "long",
    timeZone: "Africa/Maputo",
  }).format(feedbackRequest.planExpiresAt);
  const hasSubmitted = feedbackRequest.submittedAt !== null;
  const emailWasSent = feedbackRequest.emailSentAt !== null;

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <section className={pageShell}>
        <p className="mb-2 text-sm font-bold tracking-widest text-emerald-800">
          AQUAFLOW
        </p>
        <h1 className="text-2xl font-semibold text-slate-900">
          {hasSubmitted && emailWasSent
            ? "Obrigado pela sua opinião"
            : "Partilhe a sua opinião"}
        </h1>
        <p className="mt-3 text-slate-600">
          Olá, {feedbackRequest.recipientName}. A sua experiência ajuda-nos a
          melhorar a AquaFlow.
        </p>
        <div className="mt-5 rounded-lg bg-emerald-50 p-4 text-sm text-emerald-950">
          <p>
            <strong>Empresa:</strong> {feedbackRequest.companyName}
          </p>
          <p className="mt-1">
            <strong>Plano:</strong> {planLabel}
          </p>
          <p className="mt-1">
            <strong>Data de término:</strong> {expiresAt}
          </p>
        </div>

        {hasSubmitted && emailWasSent ? (
          <p className="mt-6 text-slate-600">
            A sua opinião foi enviada à equipa AquaFlow. Agradecemos o tempo
            que dedicou a partilhá-la.
          </p>
        ) : hasSubmitted ? (
          <>
            <p className="mt-6 text-amber-800" role="alert">
              A sua opinião foi guardada, mas não conseguimos encaminhá-la.
              Tente novamente.
            </p>
            <form
              action={`/api/feedback/subscription/${token}`}
              method="post"
              className="mt-5"
            >
              <button
                type="submit"
                className="rounded-md bg-emerald-800 px-5 py-3 font-semibold text-white hover:bg-emerald-900"
              >
                Tentar enviar novamente
              </button>
            </form>
          </>
        ) : (
          <form
            action={`/api/feedback/subscription/${token}`}
            method="post"
            className="mt-6 space-y-5"
          >
            {query.error === "validation" && (
              <p className="text-sm text-red-700" role="alert">
                Escolha uma avaliação e escreva uma opinião com até 5.000
                caracteres.
              </p>
            )}
            <div>
              <label
                htmlFor="rating"
                className="mb-2 block font-medium text-slate-900"
              >
                Como avalia a sua experiência?
              </label>
              <select
                id="rating"
                name="rating"
                required
                defaultValue=""
                className="w-full rounded-md border border-slate-300 px-3 py-2"
              >
                <option value="" disabled>
                  Selecione uma avaliação
                </option>
                <option value="5">5 — Muito satisfeito(a)</option>
                <option value="4">4 — Satisfeito(a)</option>
                <option value="3">3 — Nem satisfeito(a), nem insatisfeito(a)</option>
                <option value="2">2 — Insatisfeito(a)</option>
                <option value="1">1 — Muito insatisfeito(a)</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="response"
                className="mb-2 block font-medium text-slate-900"
              >
                O que correu bem ou o que podemos melhorar?
              </label>
              <textarea
                id="response"
                name="response"
                required
                minLength={5}
                maxLength={5000}
                rows={6}
                className="w-full rounded-md border border-slate-300 px-3 py-2"
                placeholder="Partilhe a sua experiência ou diga-nos como podemos ajudar."
              />
              <p className="mt-1 text-xs text-slate-500">
                A sua opinião será encaminhada à equipa AquaFlow.
              </p>
            </div>
            <button
              type="submit"
              className="rounded-md bg-emerald-800 px-5 py-3 font-semibold text-white hover:bg-emerald-900"
            >
              Enviar opinião
            </button>
          </form>
        )}
      </section>
    </main>
  );
}
