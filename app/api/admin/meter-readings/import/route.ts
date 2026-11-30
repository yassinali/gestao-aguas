import ExcelJS from "exceljs";
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { getRequestCompanyId, hasCompanyRoleAccess } from "@/lib/super-admin-company";
import { isSuperAdminEmail } from "@/lib/super-admin";
import { subscriptionWriteGuard } from "@/lib/subscription";
import { getCurrentMaputoMonth, getMaputoMonthRange } from "@/lib/maputo-month";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

const MAX_FILE_SIZE = 5 * 1024 * 1024;
const MAX_ROWS = 2_000;
const HEADERS = [
  "Número do contador",
  "Cliente",
  "Contrato",
  "Leitura anterior (m³)",
  "Leitura actual (m³)",
];

interface ImportRow {
  rowNumber: number;
  meterNumber: string;
  reading: Prisma.Decimal;
}

interface ImportPreviewRow {
  rowNumber: number;
  meterNumber: string | null;
  clientName: string | null;
  contractNumber: number | null;
  previousReading: string | null;
  reading: string | null;
  consumption: string | null;
  error: string | null;
}

function getText(value: ExcelJS.CellValue) {
  if (typeof value === "string" || typeof value === "number") {
    return String(value).trim();
  }
  return "";
}

function parseReading(value: ExcelJS.CellValue): number | null | undefined {
  if (value === null || value === undefined || value === "") return null;

  if (typeof value === "number") {
    return Number.isFinite(value) && value >= 0 ? value : undefined;
  }

  if (typeof value === "string") {
    const normalized = value.trim().replace(",", ".");
    if (!normalized) return null;
    const reading = Number(normalized);
    return Number.isFinite(reading) && reading >= 0 ? reading : undefined;
  }

  return undefined;
}

export async function POST(request: Request) {
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session || !hasCompanyRoleAccess(session.user, ["ADMIN", "CASHIER"])) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const companyId = getRequestCompanyId(request, session.user);
    if (!companyId) {
      return NextResponse.json(
        { error: "Seleccione uma empresa." },
        { status: 400 },
      );
    }

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json(
        { error: "Envie o ficheiro no formato de carregamento esperado." },
        { status: 400 },
      );
    }
    const month = formData.get("month");
    const file = formData.get("file");
    const submittedAction = formData.get("action");
    const action = typeof submittedAction === "string" ? submittedAction : "confirm";
    if (typeof month !== "string" || !(file instanceof File)) {
      return NextResponse.json(
        { error: "Seleccione o mês e o ficheiro Excel." },
        { status: 400 },
      );
    }
    if (action !== "preview" && action !== "confirm") {
      return NextResponse.json(
        { error: "Acção de importação inválida." },
        { status: 400 },
      );
    }
    if (action === "confirm") {
      const subscriptionError = await subscriptionWriteGuard(
        companyId,
        isSuperAdminEmail(session.user.email),
      );
      if (subscriptionError) return subscriptionError;
    }

    const range = getMaputoMonthRange(month);
    if (!range || month > getCurrentMaputoMonth()) {
      return NextResponse.json(
        { error: "Seleccione um mês válido, até ao mês actual." },
        { status: 400 },
      );
    }

    if (!file.name.toLowerCase().endsWith(".xlsx") || file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: "O ficheiro deve ser Excel (.xlsx) e ter no máximo 5 MB." },
        { status: 400 },
      );
    }

    const workbook = new ExcelJS.Workbook();
    try {
      await workbook.xlsx.load(await file.arrayBuffer());
    } catch {
      return NextResponse.json(
        { error: "Não foi possível ler o ficheiro Excel." },
        { status: 400 },
      );
    }

    const worksheet = workbook.getWorksheet("Leituras");
    const instructions = workbook.getWorksheet("Instruções");
    if (
      !worksheet ||
      !instructions ||
      worksheet.rowCount > MAX_ROWS + 1
    ) {
      return NextResponse.json(
        { error: "O ficheiro não contém a folha Leituras esperada ou excede 2.000 linhas." },
        { status: 400 },
      );
    }
    if (getText(instructions.getCell("B1").value) !== month) {
      return NextResponse.json(
        { error: "O mês seleccionado não corresponde ao mês indicado no modelo Excel." },
        { status: 400 },
      );
    }

    const headerMatches = HEADERS.every(
      (header, index) => getText(worksheet.getRow(1).getCell(index + 1).value) === header,
    );
    if (!headerMatches) {
      return NextResponse.json(
        { error: "Os cabeçalhos não correspondem ao modelo de leituras." },
        { status: 400 },
      );
    }

    const rows: ImportRow[] = [];
    const errors: Array<{ row: number; message: string }> = [];
    const seenMeters = new Set<string>();

    for (let rowNumber = 2; rowNumber <= worksheet.rowCount; rowNumber += 1) {
      const row = worksheet.getRow(rowNumber);
      const meterNumber = getText(row.getCell(1).value);
      const rawReading = parseReading(row.getCell(5).value);

      if (!meterNumber && rawReading === null) continue;
      if (!meterNumber) {
        errors.push({ row: rowNumber, message: "Falta o número do contador." });
        continue;
      }
      if (rawReading === null) continue;
      if (rawReading === undefined) {
        errors.push({ row: rowNumber, message: "A leitura deve ser um número igual ou superior a zero." });
        continue;
      }
      if (seenMeters.has(meterNumber)) {
        errors.push({ row: rowNumber, message: "O contador aparece mais de uma vez no ficheiro." });
        continue;
      }

      seenMeters.add(meterNumber);
      rows.push({
        rowNumber,
        meterNumber,
        reading: new Prisma.Decimal(rawReading),
      });
    }

    if (rows.length === 0 && errors.length === 0) {
      return NextResponse.json(
        { error: "Preencha pelo menos uma leitura no ficheiro." },
        { status: 400 },
      );
    }

    const meters = await prisma.meter.findMany({
      where: {
        companyId,
        meterNumber: { in: rows.map((row) => row.meterNumber) },
        status: "ACTIVE",
        isCurrentMeter: true,
        contract: {
          is: {
            isActive: true,
            client: { is: { isActive: true } },
          },
        },
      },
      select: {
        id: true,
        meterNumber: true,
        contractId: true,
        lastReading: true,
        lastReadingDate: true,
        contract: {
          select: {
            contractNumber: true,
            client: { select: { name: true } },
          },
        },
      },
    });
    const metersByNumber = new Map(meters.map((meter) => [meter.meterNumber, meter]));
    const meterIds = meters.map((meter) => meter.id);

    const [existingReadings, existingInvoices] = await Promise.all([
      prisma.meterReading.findMany({
        where: {
          companyId,
          meterId: { in: meterIds },
          readingDate: { gte: range.start, lt: range.end },
        },
        select: { meterId: true },
      }),
      prisma.invoice.findMany({
        where: {
          companyId,
          meterId: { in: meterIds },
          issuanceDate: { gte: range.start, lt: range.end },
          status: { not: "CANCELED" },
        },
        select: { meterId: true },
      }),
    ]);
    const metersWithReadings = new Set(existingReadings.map(({ meterId }) => meterId));
    const metersWithInvoices = new Set(existingInvoices.map(({ meterId }) => meterId));

    const validRows: Array<ImportRow & { meterId: string; contractId: string; previousReading: Prisma.Decimal }> = [];
    for (const row of rows) {
      const meter = metersByNumber.get(row.meterNumber);
      if (!meter) {
        errors.push({ row: row.rowNumber, message: "Contador inexistente, inactivo ou fora desta empresa." });
        continue;
      }
      if (metersWithReadings.has(meter.id)) {
        errors.push({ row: row.rowNumber, message: "Já existe uma leitura deste contador no mês seleccionado." });
        continue;
      }
      if (metersWithInvoices.has(meter.id)) {
        errors.push({ row: row.rowNumber, message: "Já existe uma factura neste mês; a leitura não foi alterada." });
        continue;
      }
      if (meter.lastReadingDate && meter.lastReadingDate >= range.start) {
        errors.push({ row: row.rowNumber, message: "Existe uma leitura mais recente; não é possível registar este mês retroactivamente." });
        continue;
      }
      if (row.reading.lt(meter.lastReading)) {
        errors.push({
          row: row.rowNumber,
          message: `A leitura é inferior à última leitura registada (${meter.lastReading.toString()} m³).`,
        });
        continue;
      }

      validRows.push({
        ...row,
        meterId: meter.id,
        contractId: meter.contractId,
        previousReading: meter.lastReading,
      });
    }

    const errorsByRow = new Map(errors.map(({ row, message }) => [row, message]));
    const validRowsByNumber = new Map(
      validRows.map((row) => [row.rowNumber, row]),
    );
    const preview: ImportPreviewRow[] = [];
    for (let rowNumber = 2; rowNumber <= worksheet.rowCount; rowNumber += 1) {
      const worksheetRow = worksheet.getRow(rowNumber);
      const meterNumber = getText(worksheetRow.getCell(1).value);
      const rawReading = worksheetRow.getCell(5).value;
      const rawReadingText = getText(rawReading);
      const reading = parseReading(rawReading);

      if (!meterNumber && !rawReadingText) continue;
      if (meterNumber && reading === null && !errorsByRow.has(rowNumber)) continue;

      const meter = metersByNumber.get(meterNumber);
      const validRow = validRowsByNumber.get(rowNumber);
      const readingValue =
        reading === undefined ? rawReadingText : reading?.toString() ?? null;

      preview.push({
        rowNumber,
        meterNumber: meterNumber || null,
        clientName: meter?.contract.client.name ?? null,
        contractNumber: meter?.contract.contractNumber ?? null,
        previousReading: meter?.lastReading.toString() ?? null,
        reading: readingValue,
        consumption:
          validRow
            ? validRow.reading.minus(validRow.previousReading).toString()
            : meter && reading !== null && reading !== undefined
              ? new Prisma.Decimal(reading).minus(meter.lastReading).toString()
              : null,
        error: errorsByRow.get(rowNumber) ?? null,
      });
    }

    if (action === "preview") {
      return NextResponse.json({
        preview,
        canConfirm: errors.length === 0 && validRows.length > 0,
        totalErrors: errors.length,
      });
    }

    if (errors.length > 0) {
      return NextResponse.json(
        {
          error: "O ficheiro contém erros. Nenhuma leitura foi registada.",
          details: errors.slice(0, 30),
          totalErrors: errors.length,
        },
        { status: 422 },
      );
    }

    const now = new Date();
    const importedAt =
      now >= range.start && now < range.end ? now : range.lastMoment;
    await prisma.$transaction(
      async (transaction) => {
        const meterIds = validRows.map((row) => row.meterId);
        const [currentMeters, existingReadings, existingInvoices] =
          await Promise.all([
            transaction.meter.findMany({
              where: {
                id: { in: meterIds },
                companyId,
                status: "ACTIVE",
                isCurrentMeter: true,
                contract: {
                  is: {
                    isActive: true,
                    client: { is: { isActive: true } },
                  },
                },
              },
              select: {
                id: true,
                contractId: true,
                lastReading: true,
                lastReadingDate: true,
              },
            }),
            transaction.meterReading.findMany({
              where: {
                companyId,
                meterId: { in: meterIds },
                readingDate: { gte: range.start, lt: range.end },
              },
              select: { meterId: true },
            }),
            transaction.invoice.findMany({
              where: {
                companyId,
                meterId: { in: meterIds },
                issuanceDate: { gte: range.start, lt: range.end },
                status: { not: "CANCELED" },
              },
              select: { meterId: true },
            }),
          ]);

        const currentMetersById = new Map(
          currentMeters.map((meter) => [meter.id, meter]),
        );
        const metersWithReadings = new Set(
          existingReadings.map(({ meterId }) => meterId),
        );
        const metersWithInvoices = new Set(
          existingInvoices.map(({ meterId }) => meterId),
        );

        for (const row of validRows) {
          const currentMeter = currentMetersById.get(row.meterId);
          if (
            !currentMeter ||
            currentMeter.contractId !== row.contractId ||
            !currentMeter.lastReading.equals(row.previousReading) ||
            (currentMeter.lastReadingDate &&
              currentMeter.lastReadingDate >= range.start) ||
            metersWithReadings.has(row.meterId) ||
            metersWithInvoices.has(row.meterId)
          ) {
            throw new Error("READING_IMPORT_CONFLICT");
          }
        }

        const created = await transaction.meterReading.createMany({
          data: validRows.map((row) => ({
            companyId,
            meterId: row.meterId,
            contractId: row.contractId,
            reading: row.reading,
            previousReading: row.previousReading,
            consumption: row.reading.minus(row.previousReading),
            readingDate: importedAt,
            recordedById: session.user.id,
            notes: `Leitura importada por Excel para ${month}.`,
          })),
        });
        if (created.count !== validRows.length) {
          throw new Error("READING_IMPORT_CONFLICT");
        }

        const readingCases = Prisma.join(
          validRows.map(
            (row) => Prisma.sql`WHEN ${row.meterId} THEN ${row.reading}`,
          ),
          " ",
        );
        const meterIdsSql = Prisma.join(
          meterIds.map((meterId) => Prisma.sql`${meterId}`),
        );
        const updated = await transaction.$executeRaw(Prisma.sql`
          UPDATE "meters"
          SET "lastReading" = CASE "id" ${readingCases} ELSE "lastReading" END,
              "lastReadingDate" = ${importedAt},
              "updatedAt" = ${new Date()}
          WHERE "companyId" = ${companyId}
            AND "id" IN (${meterIdsSql})
        `);
        if (updated !== validRows.length) {
          throw new Error("READING_IMPORT_CONFLICT");
        }
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        maxWait: 10_000,
        timeout: 60_000,
      },
    );

    return NextResponse.json({
      created: validRows.length,
      month,
      message: "Leituras registadas. Nenhuma factura foi criada.",
    });
  } catch (error) {
    if (error instanceof Error && error.message === "READING_IMPORT_CONFLICT") {
      return NextResponse.json(
        { error: "Os dados de um contador mudaram durante a importação. Actualize o modelo e tente novamente." },
        { status: 409 },
      );
    }
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2034"
    ) {
      return NextResponse.json(
        { error: "A importação entrou em conflito com outra alteração. Tente novamente." },
        { status: 409 },
      );
    }
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2028"
    ) {
      return NextResponse.json(
        { error: "A importação excedeu o tempo limite. Divida o ficheiro em grupos menores e tente novamente." },
        { status: 408 },
      );
    }

    console.error("Error importing meter readings:", error);
    return NextResponse.json(
      { error: "Não foi possível importar as leituras." },
      { status: 500 },
    );
  }
}
