import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { subscriptionWriteGuard } from "@/lib/subscription";
import { getRequestCompanyId, hasCompanyRoleAccess } from "@/lib/super-admin-company";
import { isSuperAdminEmail } from "@/lib/super-admin";

function isReadingCorrectionBody(
  value: unknown,
): value is { reading: number | string; notes?: string | null } {
  if (typeof value !== "object" || value === null || !("reading" in value)) {
    return false;
  }

  const body = value as Record<string, unknown>;
  return (
    (typeof body.reading === "number" || typeof body.reading === "string") &&
    (!("notes" in body) ||
      body.notes === null ||
      (typeof body.notes === "string" && body.notes.length <= 2000))
  );
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session || !hasCompanyRoleAccess(session.user, ["ADMIN"])) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const companyId = getRequestCompanyId(request, session.user);
    if (!companyId) {
      return NextResponse.json(
        { error: "Seleccione uma empresa." },
        { status: 400 },
      );
    }

    const subscriptionError = await subscriptionWriteGuard(
      companyId,
      isSuperAdminEmail(session.user.email),
    );
    if (subscriptionError) return subscriptionError;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Os dados da correcção não são válidos." },
        { status: 400 },
      );
    }

    if (!isReadingCorrectionBody(body)) {
      return NextResponse.json(
        { error: "Indique uma leitura válida e notas com até 2.000 caracteres." },
        { status: 400 },
      );
    }

    let correctedValue: Prisma.Decimal;
    try {
      correctedValue = new Prisma.Decimal(body.reading);
    } catch {
      return NextResponse.json(
        { error: "A leitura deve ser um número válido." },
        { status: 400 },
      );
    }
    if (!correctedValue.isFinite() || correctedValue.lt(0)) {
      return NextResponse.json(
        { error: "A leitura deve ser um número igual ou superior a zero." },
        { status: 400 },
      );
    }

    const result = await prisma.$transaction(
      async (transaction) => {
        const target = await transaction.meterReading.findFirst({
          where: { id, companyId },
          select: { id: true, meterId: true, notes: true },
        });
        if (!target) {
          return {
            error: "Leitura não encontrada nesta empresa.",
            status: 404 as const,
          };
        }

        const [readings, invoices] = await Promise.all([
          transaction.meterReading.findMany({
            where: { companyId, meterId: target.meterId },
            orderBy: [
              { readingDate: "asc" },
              { createdAt: "asc" },
              { id: "asc" },
            ],
          }),
          transaction.invoice.findMany({
            where: {
              companyId,
              meterId: target.meterId,
              isEstimated: false,
              status: { not: "CANCELED" },
            },
            orderBy: { issuanceDate: "asc" },
            select: {
              id: true,
              invoiceNumber: true,
              previousReading: true,
              currentReading: true,
              consumption: true,
              issuanceDate: true,
            },
          }),
        ]);

        const targetIndex = readings.findIndex((reading) => reading.id === id);
        if (targetIndex < 0) {
          return {
            error: "Leitura não encontrada nesta empresa.",
            status: 404 as const,
          };
        }

        const notesProvided = Object.prototype.hasOwnProperty.call(body, "notes");
        const correctedNotes = notesProvided
          ? typeof body.notes === "string"
            ? body.notes.trim() || null
            : null
          : target.notes;
        const notesChanged = notesProvided && correctedNotes !== target.notes;
        const readingChanged = !readings[targetIndex].reading.equals(correctedValue);
        const recalculatedReadings: Array<{
          id: string;
          previousReading: Prisma.Decimal;
          reading: Prisma.Decimal;
          consumption: Prisma.Decimal;
          readingDate: Date;
        }> = [];

        if (!readingChanged && !notesChanged) {
          return {
            reading: {
              id,
              reading: correctedValue.toString(),
              notes: correctedNotes,
            },
            readingsRecalculated: 0,
          };
        }

        const targetReading = readings[targetIndex];
        const targetInvoice = invoices.find(
          (invoice) =>
            targetReading.readingDate <= invoice.issuanceDate &&
            targetReading.previousReading.equals(invoice.previousReading) &&
            targetReading.reading.equals(invoice.currentReading) &&
            targetReading.consumption.equals(invoice.consumption),
        );
        if (targetInvoice) {
          return {
            error: `Não é possível corrigir esta leitura: a factura ${targetInvoice.invoiceNumber} já foi emitida.`,
            status: 409 as const,
          };
        }

        if (readingChanged) {
          let previousReading =
            targetIndex > 0
              ? readings[targetIndex - 1].reading
              : readings[targetIndex].previousReading;

          for (let index = targetIndex; index < readings.length; index += 1) {
            const currentReading =
              index === targetIndex
                ? correctedValue
                : readings[index].reading;
            if (currentReading.lt(previousReading)) {
              return {
                error: `A correcção faria a leitura da linha de ${readings[index].readingDate.toLocaleDateString("pt-PT", { timeZone: "Africa/Maputo" })} ficar abaixo da leitura anterior. Ajuste essa leitura posterior primeiro.`,
                status: 409 as const,
              };
            }

            recalculatedReadings.push({
              id: readings[index].id,
              readingDate: readings[index].readingDate,
              previousReading,
              reading: currentReading,
              consumption:
                index === targetIndex && readings[index].isInitialReading
                  ? new Prisma.Decimal(0)
                  : currentReading.minus(previousReading),
            });
            previousReading = currentReading;
          }
        }

        const assignedInvoiceIds = new Set<string>();
        const invoicesByReadingId = new Map<string, typeof invoices>();
        if (readingChanged) {
          const affectedReadingIds = new Set(
            readings.slice(targetIndex).map((reading) => reading.id),
          );
          for (const invoice of invoices) {
            const candidates = readings.filter(
              (reading) =>
                reading.readingDate <= invoice.issuanceDate &&
                reading.previousReading.equals(invoice.previousReading) &&
                reading.reading.equals(invoice.currentReading) &&
                reading.consumption.equals(invoice.consumption),
            );
            if (
              candidates.length > 1 &&
              candidates.some((reading) => affectedReadingIds.has(reading.id))
            ) {
              return {
                error: `A factura ${invoice.invoiceNumber} pode corresponder a mais de uma leitura. A correcção foi bloqueada para evitar alterar a leitura errada.`,
                status: 409 as const,
              };
            }
            const matchedReading = candidates[candidates.length - 1];
            if (!matchedReading) continue;

            assignedInvoiceIds.add(invoice.id);
            const existing = invoicesByReadingId.get(matchedReading.id) ?? [];
            existing.push(invoice);
            invoicesByReadingId.set(matchedReading.id, existing);
          }

          const unlinkedInvoices = invoices.filter(
            (invoice) =>
              !assignedInvoiceIds.has(invoice.id) &&
              recalculatedReadings.some(
                (reading) =>
                  reading.reading.equals(invoice.currentReading) &&
                  reading.readingDate <= invoice.issuanceDate,
              ),
          );
          if (unlinkedInvoices.length > 0) {
            return {
              error: `A factura ${unlinkedInvoices[0].invoiceNumber} não pode ser associada com segurança à leitura. Contacte o administrador antes de corrigir.`,
              status: 409 as const,
            };
          }

          const affectedInvoices = recalculatedReadings.flatMap(
            (reading) => invoicesByReadingId.get(reading.id) ?? [],
          );
          if (affectedInvoices.length > 0) {
            return {
              error: `Não é possível corrigir esta leitura porque a correcção afectaria a factura ${affectedInvoices[0].invoiceNumber}, que já foi emitida.`,
              status: 409 as const,
            };
          }

          for (const reading of recalculatedReadings) {
            await transaction.meterReading.update({
              where: { id: reading.id },
              data: {
                reading: reading.reading,
                previousReading: reading.previousReading,
                consumption: reading.consumption,
                ...(reading.id === id && notesProvided
                  ? { notes: correctedNotes }
                  : {}),
              },
            });
          }

          const latestReading = recalculatedReadings[recalculatedReadings.length - 1];
          await transaction.meter.update({
            where: { id: target.meterId },
            data: {
              lastReading: latestReading.reading,
              lastReadingDate: latestReading.readingDate,
            },
          });
        } else if (notesChanged) {
          await transaction.meterReading.update({
            where: { id },
            data: { notes: correctedNotes },
          });
        }

        await transaction.log.create({
          data: {
            companyId,
            userId: session.user.id,
            action: "UPDATE_METER_READING",
            entity: "MeterReading",
            entityId: id,
            description: readingChanged
              ? `Leitura corrigida de ${readings[targetIndex].reading.toString()} para ${correctedValue.toString()} m³; ${recalculatedReadings.length} leituras actualizadas.`
              : "Notas da leitura actualizadas.",
            ipAddress: request.headers.get("x-forwarded-for") || "unknown",
            userAgent: request.headers.get("user-agent") || "unknown",
          },
        });

        return {
          reading: {
            id,
            reading: correctedValue.toString(),
            notes: correctedNotes,
          },
          readingsRecalculated: recalculatedReadings.length,
        };
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        maxWait: 10_000,
        timeout: 60_000,
      },
    );

    if ("error" in result) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status },
      );
    }

    return NextResponse.json(result);
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2034"
    ) {
      return NextResponse.json(
        { error: "A leitura foi alterada por outra operação. Actualize a lista e tente novamente." },
        { status: 409 },
      );
    }
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2028"
    ) {
      return NextResponse.json(
        { error: "A correcção excedeu o tempo limite. Divida as alterações e tente novamente." },
        { status: 408 },
      );
    }
    console.error("Error updating meter reading:", error);
    return NextResponse.json(
      { error: "Não foi possível actualizar a leitura." },
      { status: 500 },
    );
  }
}
