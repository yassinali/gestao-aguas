import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

interface UnsubscribePageProps {
  params: Promise<{ key: string }>;
  searchParams: Promise<{ completed?: string }>;
}

export default async function MarketingUnsubscribePage({
  params,
  searchParams,
}: UnsubscribePageProps) {
  const [{ key }, query] = await Promise.all([params, searchParams]);
  const cookieStore = await cookies();

  const keyRecord =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      key,
    )
      ? await prisma.marketingUnsubscribeKey.findUnique({
          where: { id: key },
          select: {
            id: true,
            userId: true,
            usedAt: true,
            expiresAt: true,
          },
        })
      : null;

  async function confirmUnsubscribe(formData: FormData) {
    "use server";

    if (formData.get("consent") !== "yes") return;

    const session = await auth.api.getSession({
      headers: await headers(),
    });

    if (!session) {
      const cookieStore = await cookies();
      cookieStore.set("pendingMarketingUnsubscribeKey", key, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 60,
      });
      redirect(
        `/auth/sign-in?callbackURL=${encodeURIComponent(`/marketing/unsubscribe/${key}`)}`,
      );
    }

    const record = await prisma.marketingUnsubscribeKey.findUnique({
      where: { id: key },
      select: {
        userId: true,
        usedAt: true,
        expiresAt: true,
      },
    });

    if (
      !record ||
      record.usedAt ||
      record.expiresAt <= new Date() ||
      record.userId !== session.user.id
    ) {
      redirect(`/marketing/unsubscribe/${key}?completed=invalid`);
    }

    await prisma.$transaction([
      prisma.marketingUnsubscribeKey.update({
        where: { id: key },
        data: { usedAt: new Date() },
      }),
      prisma.user.update({
        where: { id: session.user.id },
        data: {
          marketingEmailOptIn: false,
          marketingEmailOptOutAt: new Date(),
        },
      }),
    ]);

    (await cookies()).delete("pendingMarketingUnsubscribeKey");
    redirect(`/marketing/unsubscribe/${key}?completed=yes`);
  }

  const hasPendingCookie =
    cookieStore.get("pendingMarketingUnsubscribeKey")?.value === key;

  const invalid =
    query.completed === "invalid" ||
    !keyRecord ||
    keyRecord.usedAt !== null ||
    keyRecord.expiresAt <= new Date();

  if (query.completed === "yes") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
        <section className="mx-auto w-full max-w-xl rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
          <p className="text-sm font-bold tracking-widest text-emerald-800">AQUAFLOW</p>
          <h1 className="mt-3 text-2xl font-semibold text-slate-900">
            Descadastro concluído
          </h1>
          <p className="mt-4 text-slate-600">
            Os e-mails de marketing foram desactivados para esta conta. Esta
            chave já foi utilizada e não poderá ser usada novamente.
          </p>
        </section>
      </main>
    );
  }

  if (invalid) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
        <section className="mx-auto w-full max-w-xl rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
          <p className="text-sm font-bold tracking-widest text-emerald-800">AQUAFLOW</p>
          <h1 className="mt-3 text-2xl font-semibold text-slate-900">
            Esta chave já não está disponível
          </h1>
          <p className="mt-4 text-slate-600">
            A chave pode ter sido utilizada anteriormente ou ter expirado.
          </p>
        </section>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <section className="mx-auto w-full max-w-xl rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
        <p className="text-sm font-bold tracking-widest text-emerald-800">AQUAFLOW</p>
        <h1 className="mt-3 text-2xl font-semibold text-slate-900">
          Cancelar e-mails de marketing
        </h1>
        <p className="mt-4 text-slate-600">
          Confirme que deseja deixar de receber campanhas e novidades por
          e-mail. Avisos importantes da conta continuarão a ser enviados.
        </p>
        {hasPendingCookie && (
          <p className="mt-4 rounded-md bg-emerald-50 p-3 text-sm text-emerald-900">
            O consentimento foi registado nesta página. Confirme novamente para
            concluir o descadastro depois de iniciar sessão.
          </p>
        )}
        <form action={confirmUnsubscribe} className="mt-6">
          <label className="flex items-start gap-3 text-sm text-slate-700">
            <input
              type="checkbox"
              name="consent"
              value="yes"
              required
              className="mt-1 h-4 w-4"
            />
            <span>
              Consinto em desactivar os e-mails de marketing desta conta.
            </span>
          </label>
          <button
            type="submit"
            className="mt-5 rounded-md bg-emerald-800 px-5 py-3 font-semibold text-white hover:bg-emerald-900"
          >
            Confirmar descadastro
          </button>
        </form>
      </section>
    </main>
  );
}
