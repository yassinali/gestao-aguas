import ExcelJS from "exceljs";
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { subscriptionWriteGuard } from "@/lib/subscription";
import { getRequestCompanyId, hasCompanyRoleAccess } from "@/lib/super-admin-company";
import { isSuperAdminEmail } from "@/lib/super-admin";
import { getMaputoMonthRange } from "@/lib/maputo-month";

export const runtime = "nodejs";

const MONTH = "2026-11";
const MAX_FILE_SIZE = 5 * 1024 * 1024;
const MAX_ROWS = 2_000;
const REQUIRED_SHEETS = ["Novembro Zona A", "Novembro Zona B"] as const;

type Zone = "A" | "B";
type ReadingKind = "previousReading" | "currentReading";
type ReadingMode = "REGULAR" | "INITIAL" | "NO_READING";

interface ImportRow {
  rowKey: string;
  rowNumber: number;
  zone: Zone;
  meterNumber: string;
  clientName: string;
  previousReading: string;
  currentReading: string;
  readingMode: ReadingMode;
  excelSituation: string;
  excelObservation: string;
  validationError: string | null;
}

interface SubmittedRow {
  rowKey: string;
  rowNumber: number;
  zone: Zone;
  meterNumber: string;
  clientName: string;
  previousReading: string;
  currentReading: string;
  readingMode: ReadingMode;
  excelSituation: string;
  excelObservation: string;
}

function normalizeText(value: string) {
  return value.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function getCellValue(value: ExcelJS.CellValue): ExcelJS.CellValue {
  if (value && typeof value === "object" && "result" in value) {
    return value.result ?? null;
  }
  return value;
}

function getReadingText(value: ExcelJS.CellValue) {
  const resolved = getCellValue(value);
  if (typeof resolved === "number" && Number.isFinite(resolved)) {
    return String(resolved);
  }
  if (typeof resolved === "string") return resolved.trim();
  return "";
}

function getCellText(cell: ExcelJS.Cell) {
  const value = getCellValue(cell.value);
  if (typeof value === "string" || typeof value === "number") {
    return String(value).trim();
  }
  if (value && typeof value === "object" && "richText" in value) {
    return value.richText.map((item) => item.text).join("").trim();
  }
  if (value && typeof value === "object" && "text" in value && typeof value.text === "string") {
    return value.text.trim();
  }
  return "";
}

function addUniqueMessage(messages: string[], value: string) {
  const message = value.trim();
  if (message && !messages.includes(message)) messages.push(message);
}

function isInitialReadingMessage(value: string) {
  return /primeit|primeir|inicial/.test(normalizeText(value));
}

function getCutMessageType(value: string) {
  const normalized = normalizeText(value);
  return {
    notice: /aviso.{0,12}corte/.test(normalized),
    order:
      /ordem.{0,12}corte|corte.{0,12}imediato|pediu.{0,12}para.{0,12}cortar|pedido.{0,12}de.{0,12}corte/.test(
        normalized,
      ),
  };
}

function getReadingKind(label: string): ReadingKind | null {
  const normalized = normalizeText(label);
  if (/anter|ante|amte|amter|ant/.test(normalized)) return "previousReading";
  if (/actual|atual/.test(normalized) || normalized === "leitura") {
    return "currentReading";
  }
  return null;
}

function getZoneFromSheetName(name: string): Zone | null {
  const normalized = normalizeText(name);
  if (normalized === "novembro zona a") return "A";
  if (normalized === "novembro zona b") return "B";
  return null;
}

function parseWorksheet(worksheet: ExcelJS.Worksheet, zone: Zone): ImportRow[] {
  const records = new Map<
    string,
    {
      rowKey: string;
      rowNumber: number;
      zone: Zone;
      meterNumber: string;
      clientName: string;
      previousReading: string;
      currentReading: string;
      validationError: string | null;
      seenPrevious: boolean;
      seenCurrent: boolean;
      isInitialReading: boolean;
      excelSituations: string[];
      excelObservations: string[];
    }
  >();

  const header = worksheet.getRow(14);
  if (
    normalizeText(getCellText(header.getCell(2))) !== "codigo" ||
    normalizeText(getCellText(header.getCell(3))) !== "nome do cliente" ||
    normalizeText(getCellText(header.getCell(5))) !== "leituras"
  ) {
    throw new Error(`A folha "${worksheet.name.trim()}" não tem as colunas esperadas.`);
  }

  worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber < 15) return;

    const meterNumber = getCellText(row.getCell(2));
    const clientName = getCellText(row.getCell(3));
    const readingLabel = normalizeText(getCellText(row.getCell(5)));
    const excelSituation = getCellText(row.getCell(10));
    const excelObservation = getCellText(row.getCell(12));
    if (!meterNumber && !clientName && !readingLabel) return;

    const kind = getReadingKind(readingLabel);
    const groupingKey = meterNumber
      ? `${zone}:${normalizeText(meterNumber)}:${normalizeText(clientName)}`
      : `${zone}:missing:${normalizeText(clientName) || rowNumber}`;
    let record = records.get(groupingKey);

    if (!record) {
      record = {
        rowKey: groupingKey,
        rowNumber,
        zone,
        meterNumber,
        clientName,
        previousReading: "",
        currentReading: "",
        validationError: null,
        seenPrevious: false,
        seenCurrent: false,
        isInitialReading: false,
        excelSituations: [],
        excelObservations: [],
      };
      records.set(groupingKey, record);
    }

    addUniqueMessage(record.excelSituations, excelSituation);
    addUniqueMessage(record.excelObservations, excelObservation);
    if (isInitialReadingMessage(`${excelSituation} ${excelObservation}`)) {
      record.isInitialReading = true;
    }

    if (!kind) {
      if (readingLabel === "leitura" && getReadingText(row.getCell(6).value)) {
        record.currentReading = getReadingText(row.getCell(6).value);
        record.seenCurrent = true;
        return;
      }
      record.validationError = "Tipo de leitura não reconhecido na folha Excel.";
      return;
    }

    const wasSeen = kind === "previousReading" ? record.seenPrevious : record.seenCurrent;
    if (wasSeen) {
      record.validationError = "A folha contém mais de uma linha deste tipo de leitura para o contador.";
    }
    if (kind === "previousReading") record.seenPrevious = true;
    else record.seenCurrent = true;

    const readingText = getReadingText(row.getCell(6).value);
    record[kind] = readingText;
    if (!record.clientName && clientName) {
      record.clientName = clientName;
    }
  });

  return Array.from(records.values()).map((record) => {
    let validationError = record.validationError;
    if (!record.meterNumber) validationError ??= "Falta o código/número do contador.";
    if (!record.clientName) validationError ??= "Falta o nome do cliente.";

    const previousReading = record.isInitialReading ? "0" : record.previousReading;
    const currentValue = parseDecimal(record.currentReading);
    const previousValue = parseDecimal(previousReading);
    let readingMode: ReadingMode = record.isInitialReading
      ? "INITIAL"
      : "REGULAR";
    if (!record.seenCurrent || !record.currentReading) {
      readingMode = "NO_READING";
    } else if (
      !record.isInitialReading &&
      currentValue &&
      previousValue &&
      currentValue.lt(previousValue)
    ) {
      readingMode = "NO_READING";
    } else if (
      !record.isInitialReading &&
      (!record.seenPrevious || !record.previousReading)
    ) {
      validationError ??=
        "Falta a leitura anterior. Marque como primeira leitura se não existir uma leitura anterior.";
    }

    return {
      rowKey: record.rowKey,
      rowNumber: record.rowNumber,
      zone: record.zone,
      meterNumber: record.meterNumber,
      clientName: record.clientName,
      previousReading,
      currentReading: record.currentReading,
      readingMode,
      excelSituation: record.excelSituations.join(" | "),
      excelObservation: record.excelObservations.join(" | "),
      validationError,
    };
  });
}

function parseDecimal(value: string): Prisma.Decimal | null {
  const normalized = value.trim().replace(",", ".");
  if (!/^\d+(?:\.\d+)?$/.test(normalized)) return null;
  const decimal = new Prisma.Decimal(normalized);
  return decimal.isFinite() && decimal.gte(0) ? decimal : null;
}

function getImportNotes(row: SubmittedRow) {
  const notes = [
    `Importação de Novembro 2026 - Zona ${row.zone}.`,
    row.excelSituation ? `Situação no Excel: ${row.excelSituation}.` : "",
    row.excelObservation ? `Observação do Excel: ${row.excelObservation}.` : "",
    row.readingMode === "INITIAL"
      ? "Primeira leitura; valor guardado como base, sem consumo facturável."
      : "",
    row.readingMode === "NO_READING"
      ? `Sem leitura actual; valores do Excel: anterior “${row.previousReading || "—"}”, actual “${row.currentReading || "—"}”.`
      : "",
  ].filter(Boolean);
  return notes.join(" ").slice(0, 2000);
}

function isZone(value: unknown): value is Zone {
  return value === "A" || value === "B";
}

function isReadingMode(value: unknown): value is ReadingMode {
  return value === "REGULAR" || value === "INITIAL" || value === "NO_READING";
}

function normalizeSubmittedRows(value: unknown): SubmittedRow[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_ROWS) {
    return null;
  }

  const rows: SubmittedRow[] = [];
  for (const [index, item] of value.entries()) {
    if (
      !item ||
      typeof item !== "object" ||
      !("rowKey" in item) ||
      !("zone" in item) ||
      !("meterNumber" in item) ||
      !("clientName" in item) ||
      !("previousReading" in item) ||
      !("currentReading" in item) ||
      !("readingMode" in item) ||
      !("excelSituation" in item) ||
      !("excelObservation" in item)
    ) {
      return null;
    }
    const row = item as Record<string, unknown>;
    if (
      typeof row.rowKey !== "string" ||
      !isZone(row.zone) ||
      typeof row.meterNumber !== "string" ||
      typeof row.clientName !== "string" ||
      typeof row.previousReading !== "string" ||
      typeof row.currentReading !== "string" ||
      !isReadingMode(row.readingMode) ||
      typeof row.excelSituation !== "string" ||
      typeof row.excelObservation !== "string" ||
      row.excelSituation.length > 1000 ||
      row.excelObservation.length > 1000
    ) {
      return null;
    }
    rows.push({
      rowKey: row.rowKey,
      rowNumber: typeof row.rowNumber === "number" ? row.rowNumber : index + 1,
      zone: row.zone,
      meterNumber: row.meterNumber.trim().toUpperCase(),
      clientName: row.clientName.trim(),
      previousReading: row.previousReading.trim(),
      currentReading: row.currentReading.trim(),
      readingMode: row.readingMode,
      excelSituation: row.excelSituation.trim(),
      excelObservation: row.excelObservation.trim(),
    });
  }
  return rows;
}

async function validateRows(rows: SubmittedRow[], companyId: string) {
  const errors = new Map<string, string>();
  const normalizedMeters = new Map<string, SubmittedRow[]>();

  for (const row of rows) {
    const meterKey = normalizeText(row.meterNumber);
    if (!row.meterNumber) errors.set(row.rowKey, "Indique o código/número do contador.");
    if (!row.clientName) errors.set(row.rowKey, "Indique o nome do cliente.");
    if (row.clientName.length > 200) errors.set(row.rowKey, "O nome do cliente excede 200 caracteres.");

    if (row.readingMode !== "NO_READING") {
      const currentReading = parseDecimal(row.currentReading);
      if (!currentReading) {
        errors.set(row.rowKey, "A leitura actual deve ser um número igual ou superior a zero.");
      }

      if (row.readingMode === "REGULAR") {
        const previousReading = parseDecimal(row.previousReading);
        if (!previousReading) {
          errors.set(row.rowKey, "A leitura anterior deve ser um número igual ou superior a zero.");
        }
        if (
          previousReading &&
          currentReading &&
          currentReading.lt(previousReading)
        ) {
          errors.set(
            row.rowKey,
            "A leitura actual é inferior à anterior. Marque a linha como “Sem leitura” ou corrija os valores.",
          );
        }
      }
    }

    if (meterKey) {
      const groupedRows = normalizedMeters.get(meterKey) ?? [];
      groupedRows.push(row);
      normalizedMeters.set(meterKey, groupedRows);
    }
  }

  for (const duplicateRows of normalizedMeters.values()) {
    if (duplicateRows.length > 1) {
      for (const row of duplicateRows) {
        errors.set(row.rowKey, "O número do contador aparece mais de uma vez no carregamento.");
      }
    }
  }

  const meterNumbers = Array.from(normalizedMeters.keys());
  if (meterNumbers.length > 0) {
    const existingMeters = await prisma.meter.findMany({
      where: {
        companyId,
        meterNumber: { in: meterNumbers, mode: "insensitive" },
      },
      select: { meterNumber: true },
    });
    const existingNumbers = new Set(existingMeters.map((meter) => normalizeText(meter.meterNumber)));
    for (const row of rows) {
      if (existingNumbers.has(normalizeText(row.meterNumber))) {
        errors.set(row.rowKey, "Este número de contador já está registado nesta empresa.");
      }
    }
  }

  const names = Array.from(new Set(rows.map((row) => row.clientName).filter(Boolean)));
  if (names.length > 0) {
    const existingClients = await prisma.client.findMany({
      where: {
        companyId,
        name: { in: names, mode: "insensitive" },
      },
      select: { id: true, name: true, isActive: true },
    });
    const clientsByName = new Map<string, typeof existingClients>();
    for (const client of existingClients) {
      const key = normalizeText(client.name);
      clientsByName.set(key, [...(clientsByName.get(key) ?? []), client]);
    }
    for (const row of rows) {
      const matches = clientsByName.get(normalizeText(row.clientName)) ?? [];
      if (matches.length > 1) {
        errors.set(row.rowKey, "Existem vários clientes com este nome. Corrija o nome antes de importar.");
      } else if (matches.length === 1 && !matches[0].isActive) {
        errors.set(row.rowKey, "Já existe um cliente inactivo com este nome.");
      }
    }
  }

  return errors;
}

function formatErrors(rows: SubmittedRow[], errors: Map<string, string>) {
  return rows
    .filter((row) => errors.has(row.rowKey))
    .map((row) => ({
      rowKey: row.rowKey,
      rowNumber: row.rowNumber,
      zone: row.zone,
      message: errors.get(row.rowKey),
    }));
}

async function createContractNumber(
  transaction: Prisma.TransactionClient,
  companyId: string,
  reservedNumbers: Set<number>,
) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const contractNumber = Math.floor(100_000 + Math.random() * 900_000);
    if (reservedNumbers.has(contractNumber)) continue;
    const existing = await transaction.contract.findUnique({
      where: { companyId_contractNumber: { companyId, contractNumber } },
      select: { id: true },
    });
    if (!existing) {
      reservedNumbers.add(contractNumber);
      return contractNumber;
    }
  }
  throw new Error("CONTRACT_NUMBER_GENERATION_FAILED");
}

export async function POST(request: Request) {
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session || !hasCompanyRoleAccess(session.user, ["ADMIN", "CASHIER"])) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const companyId = getRequestCompanyId(request, session.user);
    if (!companyId) {
      return NextResponse.json({ error: "Seleccione uma empresa." }, { status: 400 });
    }

    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.includes("multipart/form-data")) {
      let formData: FormData;
      try {
        formData = await request.formData();
      } catch {
        return NextResponse.json({ error: "Envie um ficheiro Excel válido." }, { status: 400 });
      }
      const file = formData.get("file");
      if (!(file instanceof File)) {
        return NextResponse.json({ error: "Seleccione o ficheiro Excel." }, { status: 400 });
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
        return NextResponse.json({ error: "Não foi possível ler o ficheiro Excel." }, { status: 400 });
      }

      const worksheets = REQUIRED_SHEETS.map((requiredName) =>
        workbook.worksheets.find(
          (worksheet) => normalizeText(worksheet.name) === normalizeText(requiredName),
        ),
      );
      if (worksheets.some((worksheet) => !worksheet)) {
        return NextResponse.json(
          { error: "O ficheiro deve conter as folhas “Novembro Zona A” e “Novembro Zona B”." },
          { status: 400 },
        );
      }

      const rows = worksheets.flatMap((worksheet) => {
        const zone = getZoneFromSheetName(worksheet!.name);
        if (!zone) throw new Error("INVALID_IMPORT_ZONE");
        return parseWorksheet(worksheet!, zone);
      });
      if (rows.length === 0) {
        return NextResponse.json({ error: "As folhas de Novembro não têm registos para importar." }, { status: 400 });
      }
      if (rows.length > MAX_ROWS) {
        return NextResponse.json({ error: "O ficheiro excede o limite de 2.000 contadores." }, { status: 400 });
      }

      const submittedRows = rows.map(({ validationError: _validationError, ...row }) => row);
      const errors = await validateRows(submittedRows, companyId);
      for (const row of rows) {
        if (row.validationError) errors.set(row.rowKey, row.validationError);
      }
      const preview = rows.map((row) => ({
        ...row,
        validationError: errors.get(row.rowKey) ?? null,
      }));
      return NextResponse.json({
        month: MONTH,
        rows: preview,
        canConfirm: preview.every((row) => row.validationError === null),
        totalErrors: preview.filter((row) => row.validationError !== null).length,
      });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Os dados de confirmação são inválidos." }, { status: 400 });
    }
    if (!body || typeof body !== "object" || !("rows" in body)) {
      return NextResponse.json({ error: "Indique as linhas revistas antes de confirmar." }, { status: 400 });
    }
    const rows = normalizeSubmittedRows((body as { rows: unknown }).rows);
    if (!rows) {
      return NextResponse.json({ error: "A lista de linhas está vazia ou tem um formato inválido." }, { status: 400 });
    }

    const subscriptionError = await subscriptionWriteGuard(
      companyId,
      isSuperAdminEmail(session.user.email),
    );
    if (subscriptionError) return subscriptionError;

    const range = getMaputoMonthRange(MONTH);
    if (!range) throw new Error("INVALID_IMPORT_MONTH");
    const errors = await validateRows(rows, companyId);
    if (errors.size > 0) {
      return NextResponse.json(
        {
          error: "Corrija os campos assinalados antes de confirmar. Nenhum registo foi criado.",
          details: formatErrors(rows, errors),
        },
        { status: 422 },
      );
    }

    const reservedContractNumbers = new Set<number>();
    const created = await prisma.$transaction(
      async (transaction) => {
        const submittedMeterNumbers = rows.map((row) => row.meterNumber);
        const existingMeters = await transaction.meter.findMany({
          where: {
            companyId,
            meterNumber: { in: submittedMeterNumbers, mode: "insensitive" },
          },
          select: { meterNumber: true },
        });
        if (existingMeters.length > 0) throw new Error("DUPLICATE_METER_NUMBER");

        const names = Array.from(new Set(rows.map((row) => row.clientName)));
        const existingClients = await transaction.client.findMany({
          where: { companyId, name: { in: names, mode: "insensitive" } },
          select: { id: true, name: true, isActive: true },
        });
        const clientsByName = new Map<string, typeof existingClients>();
        for (const client of existingClients) {
          const key = normalizeText(client.name);
          clientsByName.set(key, [...(clientsByName.get(key) ?? []), client]);
        }

        const clientRecords = new Map<string, { clientId: string; contractId: string }>();
        const importedNotices = new Map<string, { id: string; message: string }>();
        let clientsCreated = 0;
        let readingsCreated = 0;
        let initialReadings = 0;
        let rowsWithoutReading = 0;
        let cutOrdersCreated = 0;
        for (const row of rows) {
          const nameKey = normalizeText(row.clientName);
          let clientRecord = clientRecords.get(nameKey);
          if (!clientRecord) {
            const matches = clientsByName.get(nameKey) ?? [];
            if (matches.length > 1 || (matches.length === 1 && !matches[0].isActive)) {
              throw new Error("CLIENT_MATCH_CONFLICT");
            }

            let clientId = matches[0]?.id;
            if (!clientId) {
              const client = await transaction.client.create({
                data: {
                  companyId,
                  createdById: session.user.id,
                  name: row.clientName,
                  email: null,
                  phone: "",
                  address: "",
                },
                select: { id: true },
              });
              clientId = client.id;
              clientsCreated += 1;
            }
            let contract = await transaction.contract.findFirst({
              where: { companyId, clientId, isActive: true },
              orderBy: { createdAt: "asc" },
              select: { id: true },
            });
            if (!contract) {
              contract = await transaction.contract.create({
                data: {
                  companyId,
                  clientId,
                  contractNumber: await createContractNumber(
                    transaction,
                    companyId,
                    reservedContractNumbers,
                  ),
                  isActive: true,
                },
                select: { id: true },
              });
            }
            clientRecord = { clientId, contractId: contract.id };
            clientRecords.set(nameKey, clientRecord);
          }

          const previousReading = parseDecimal(row.previousReading);
          const reading = parseDecimal(row.currentReading);
          const noReading = row.readingMode === "NO_READING";
          const initialReading = row.readingMode === "INITIAL";
          if (!noReading && !reading) throw new Error("INVALID_READING_VALUE");
          if (!noReading && !initialReading && !previousReading) {
            throw new Error("INVALID_READING_VALUE");
          }
          const meterReading = reading ?? previousReading ?? new Prisma.Decimal(0);
          const notes = getImportNotes(row);
          const meter = await transaction.meter.create({
            data: {
              companyId,
              contractId: clientRecord.contractId,
              meterNumber: row.meterNumber,
              serialNumber: "",
              zone: row.zone,
              status: "ACTIVE",
              installationDate: range.start,
              lastReading: noReading
                ? previousReading ?? new Prisma.Decimal(0)
                : meterReading,
              lastReadingDate: noReading ? null : range.lastMoment,
              isCurrentMeter: true,
              notes,
            },
            select: { id: true },
          });

          if (noReading) {
            rowsWithoutReading += 1;
          } else {
            const currentValue = reading;
            const previousValue = initialReading
              ? new Prisma.Decimal(0)
              : previousReading;
            if (!currentValue || !previousValue) {
              throw new Error("INVALID_READING_VALUE");
            }
            await transaction.meterReading.create({
              data: {
                companyId,
                meterId: meter.id,
                contractId: clientRecord.contractId,
                reading: currentValue,
                previousReading: previousValue,
                consumption: currentValue.minus(previousValue),
                readingDate: range.lastMoment,
                recordedById: session.user.id,
                notes,
                isInitialReading: initialReading,
              },
            });
            readingsCreated += 1;
            if (initialReading) initialReadings += 1;
          }

          const cutText = [row.excelSituation, row.excelObservation]
            .filter(Boolean)
            .join(" | ");
          const cutTypes = getCutMessageType(cutText);
          const cutMessage = row.excelObservation || row.excelSituation;
          const cycleKey = `EXCEL_IMPORT:${MONTH}`;
          if (cutTypes.order && cutMessage) {
            await transaction.cutOrder.create({
              data: {
                companyId,
                clientId: clientRecord.clientId,
                contractId: clientRecord.contractId,
                meterId: meter.id,
                cycleKey,
                message: cutMessage.slice(0, 2000),
              },
            });
            cutOrdersCreated += 1;
          }
          if (cutTypes.notice && cutMessage) {
            const existing = importedNotices.get(clientRecord.clientId);
            const nextMessage = existing
              ? [existing.message, cutMessage]
                  .filter((message, index, messages) => messages.indexOf(message) === index)
                  .join(" | ")
                  .slice(0, 2000)
              : cutMessage.slice(0, 2000);
            if (existing) {
              await transaction.cutNotice.update({
                where: { id: existing.id },
                data: { message: nextMessage },
              });
              importedNotices.set(clientRecord.clientId, {
                id: existing.id,
                message: nextMessage,
              });
            } else {
              const notice = await transaction.cutNotice.create({
                data: {
                  companyId,
                  clientId: clientRecord.clientId,
                  contractId: clientRecord.contractId,
                  meterId: meter.id,
                  cycleKey,
                  source: "EXCEL_IMPORT",
                  message: nextMessage,
                  debtAmount: new Prisma.Decimal(0),
                  overdueInvoiceCount: 0,
                  overdueDays: 0,
                },
                select: { id: true },
              });
              importedNotices.set(clientRecord.clientId, {
                id: notice.id,
                message: nextMessage,
              });
            }
          }
        }
        return {
          meterCount: rows.length,
          clientsCreated,
          readingsCreated,
          initialReadings,
          rowsWithoutReading,
          cutOrdersCreated,
          cutNoticesCreated: importedNotices.size,
        };
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        maxWait: 10_000,
        timeout: 60_000,
      },
    );

    return NextResponse.json({
      created: created.meterCount,
      clientsCreated: created.clientsCreated,
      readingsCreated: created.readingsCreated,
      initialReadings: created.initialReadings,
      rowsWithoutReading: created.rowsWithoutReading,
      cutOrdersCreated: created.cutOrdersCreated,
      cutNoticesCreated: created.cutNoticesCreated,
      month: MONTH,
      message: "Clientes, contadores e leituras registados. Nenhuma factura foi criada.",
    });
  } catch (error) {
    if (error instanceof Error && error.message === "DUPLICATE_METER_NUMBER") {
      return NextResponse.json(
        { error: "Um dos números de contador foi registado durante a revisão. Actualize os dados e tente novamente." },
        { status: 409 },
      );
    }
    if (error instanceof Error && error.message === "CLIENT_MATCH_CONFLICT") {
      return NextResponse.json(
        { error: "Os dados de um cliente mudaram durante a importação. Actualize a pré-visualização e tente novamente." },
        { status: 409 },
      );
    }
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      (error.code === "P2002" || error.code === "P2034")
    ) {
      return NextResponse.json(
        { error: "A importação entrou em conflito com outro registo. Verifique os números dos contadores e tente novamente." },
        { status: 409 },
      );
    }
    if (error instanceof Error && error.message === "CONTRACT_NUMBER_GENERATION_FAILED") {
      return NextResponse.json({ error: "Não foi possível gerar um número de contrato." }, { status: 500 });
    }
    console.error("Error importing November clients and readings:", error);
    return NextResponse.json(
      { error: "Não foi possível importar os clientes e leituras de Novembro." },
      { status: 500 },
    );
  }
}
