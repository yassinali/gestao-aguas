"use client";

import type React from "react";
import { useMemo, useRef, useState } from "react";
import { useSessionData } from "@/lib/hooks/useSessionData";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { AlertCircle, Check, FileSpreadsheet, Upload } from "lucide-react";
import { toast } from "sonner";

type Zone = "A" | "B";
type ReadingMode = "REGULAR" | "INITIAL" | "NO_READING";
type EditableField =
  | "zone"
  | "meterNumber"
  | "clientName"
  | "previousReading"
  | "currentReading";

interface ImportPreviewRow {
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

function parseReading(value: string) {
  const normalized = value.trim().replace(",", ".");
  if (!/^\d+(?:\.\d+)?$/.test(normalized)) return null;
  const reading = Number(normalized);
  return Number.isFinite(reading) && reading >= 0 ? reading : null;
}

function getRowError(row: ImportPreviewRow, rows: ImportPreviewRow[]) {
  if (!row.meterNumber.trim()) return "Indique o código/número do contador.";
  if (!row.clientName.trim()) return "Indique o nome do cliente.";
  if (row.readingMode !== "NO_READING") {
    const currentReading = parseReading(row.currentReading);
    if (currentReading === null) return "Indique uma leitura actual válida.";
    if (row.readingMode === "REGULAR") {
      const previousReading = parseReading(row.previousReading);
      if (previousReading === null) return "Indique uma leitura anterior válida.";
      if (currentReading < previousReading) {
        return "A leitura actual é inferior à anterior. Marque como sem leitura ou corrija os valores.";
      }
    }
  }

  const duplicateMeter = rows.some(
    (other) =>
      other.rowKey !== row.rowKey &&
      other.meterNumber.trim().toLocaleLowerCase() ===
        row.meterNumber.trim().toLocaleLowerCase(),
  );
  if (duplicateMeter) return "O número do contador aparece mais de uma vez no carregamento.";

  if (
    row.validationError &&
    !row.validationError.includes("aparece mais de uma vez no carregamento")
  ) {
    return row.validationError;
  }
  return null;
}

function canClearValidationError(
  errorMessage: string | null,
  field: EditableField | "readingMode",
) {
  const error = errorMessage?.toLocaleLowerCase() ?? "";
  if (field === "readingMode") return error.includes("leitura");
  if (field === "previousReading" || field === "currentReading") {
    return error.includes("leitura") || error.includes("tipo de leitura");
  }
  if (field === "meterNumber") {
    return error.includes("contador") || error.includes("código");
  }
  if (field === "clientName") {
    return error.includes("cliente") || error.includes("nome");
  }
  return false;
}

function getRowWarning(row: ImportPreviewRow) {
  if (row.readingMode === "INITIAL") {
    return "Primeira leitura: será guardada como valor-base, sem leitura anterior.";
  }
  if (row.readingMode !== "NO_READING") return null;

  const previousReading = parseReading(row.previousReading);
  const currentReading = parseReading(row.currentReading);
  if (
    previousReading !== null &&
    currentReading !== null &&
    currentReading < previousReading
  ) {
    return "A leitura actual é inferior à anterior. O cliente e o contador serão gravados, sem criar uma leitura.";
  }
  if (row.currentReading.trim()) {
    return "Marcada como sem leitura. O valor actual será guardado nas notas, sem criar uma leitura.";
  }
  return "Sem leitura actual. O cliente e o contador serão gravados, sem criar uma leitura.";
}

function isReadingMode(value: string): value is ReadingMode {
  return value === "REGULAR" || value === "INITIAL" || value === "NO_READING";
}

export default function ClientImportPage() {
  const { data: session } = useSessionData();
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewRows, setPreviewRows] = useState<ImportPreviewRow[] | null>(null);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const rowErrors = useMemo(
    () => previewRows?.map((row) => getRowError(row, previewRows)) ?? [],
    [previewRows],
  );
  const canConfirm =
    !!previewRows && previewRows.length > 0 && rowErrors.every((error) => !error);

  const handlePreview = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedFile) {
      toast.error("Seleccione o ficheiro Excel de Novembro.");
      return;
    }

    setIsPreviewing(true);
    setPreviewRows(null);
    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      const response = await fetch("/api/admin/clients/import", {
        method: "POST",
        body: formData,
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Não foi possível ler o ficheiro.");

      setPreviewRows(data.rows);
      const invalidRows = data.rows.filter(
        (row: ImportPreviewRow) =>
          getRowError(row, data.rows as ImportPreviewRow[]) !== null,
      ).length;
      if (invalidRows) {
        toast.error(`${invalidRows} contador(es) precisam de correcção antes de importar.`);
      } else {
        const noReadingCount = data.rows.filter(
          (row: ImportPreviewRow) => row.readingMode === "NO_READING",
        ).length;
        const initialCount = data.rows.filter(
          (row: ImportPreviewRow) => row.readingMode === "INITIAL",
        ).length;
        toast.success(
          `${data.rows.length} contadores prontos; ${noReadingCount} sem leitura e ${initialCount} primeira(s) leitura(s).`,
        );
      }
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Não foi possível pré-visualizar o ficheiro.",
      );
    } finally {
      setIsPreviewing(false);
    }
  };

  const updateRow = (rowKey: string, field: EditableField, value: string) => {
    setPreviewRows((rows) =>
      rows?.map((row) =>
        row.rowKey === rowKey
          ? {
              ...row,
              [field]: field === "meterNumber" ? value.toUpperCase() : value,
              validationError: canClearValidationError(row.validationError, field)
                ? null
                : row.validationError,
            }
          : row,
      ) ?? null,
    );
  };

  const updateReadingMode = (rowKey: string, value: string) => {
    if (!isReadingMode(value)) return;
    setPreviewRows((rows) =>
      rows?.map((row) =>
        row.rowKey === rowKey
          ? {
              ...row,
              readingMode: value,
              previousReading:
                value === "INITIAL" ? "0" : row.previousReading,
              validationError: canClearValidationError(
                row.validationError,
                "readingMode",
              )
                ? null
                : row.validationError,
            }
          : row,
      ) ?? null,
    );
  };

  const handleConfirm = async () => {
    if (!previewRows || !canConfirm) return;
    setIsImporting(true);
    try {
      const response = await fetch("/api/admin/clients/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rows: previewRows.map(
            ({
              rowKey,
              rowNumber,
              zone,
              meterNumber,
              clientName,
              previousReading,
              currentReading,
              readingMode,
              excelSituation,
              excelObservation,
            }) => ({
              rowKey,
              rowNumber,
              zone,
              meterNumber,
              clientName,
              previousReading,
              currentReading,
              readingMode,
              excelSituation,
              excelObservation,
            }),
          ),
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        if (Array.isArray(data.details)) {
          const errors = new Map<string, string>(
            data.details.map(
              (item: { rowKey: string; message: string }) =>
                [item.rowKey, item.message] as [string, string],
            ),
          );
          setPreviewRows((rows) =>
            rows?.map((row) => {
              const error = errors.get(row.rowKey);
              return {
                ...row,
                validationError: error ?? row.validationError,
              };
            }) ?? null,
          );
        }
        throw new Error(data.error || "Não foi possível registar os dados.");
      }

      toast.success(
        `${data.clientsCreated} clientes e ${data.created} contadores registados; ${data.readingsCreated} leituras gravadas, ${data.rowsWithoutReading} sem leitura, ${data.cutOrdersCreated} ordens e ${data.cutNoticesCreated} avisos de corte importados. Nenhuma factura foi criada.`,
      );
      setPreviewRows(null);
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Não foi possível importar os dados.",
      );
    } finally {
      setIsImporting(false);
    }
  };

  if (
    !session ||
    (session.user.role !== "ADMIN" && session.user.role !== "CASHIER")
  ) {
    return <p className="p-8">Não tem permissão para aceder a esta página.</p>;
  }

  return (
    <div className="space-y-6 p-8">
      <div>
        <h1 className="flex items-center gap-2 text-3xl font-bold text-neutral-dark">
          <FileSpreadsheet className="h-8 w-8 text-primary" />
          Carregar mapa de clientes
        </h1>
        <p className="mt-2 text-neutral-medium">
          Importe apenas Novembro de 2026, nas Zonas A e B.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Ficheiro Excel</CardTitle>
          <CardDescription>
            Serão usadas as folhas “Novembro Zona A” e “Novembro Zona B”. O
            código será o número do contador; clientes novos ficam sem email,
            telefone e morada até completar esses dados. As mensagens do Excel
            aparecem no preview, incluindo avisos e ordens de corte.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handlePreview} className="flex flex-col gap-4 sm:flex-row sm:items-end">
            <div className="flex-1 space-y-2">
              <Label htmlFor="client-import-file">Mapa Excel (.xlsx)</Label>
              <Input
                ref={fileInputRef}
                id="client-import-file"
                type="file"
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                disabled={isPreviewing || isImporting}
                onChange={(event) => {
                  setSelectedFile(event.target.files?.[0] ?? null);
                  setPreviewRows(null);
                }}
              />
            </div>
            <Button type="submit" disabled={!selectedFile || isPreviewing || isImporting}>
              <Upload className="mr-2 h-4 w-4" />
              {isPreviewing ? "A analisar..." : "Pré-visualizar mapa"}
            </Button>
          </form>
        </CardContent>
      </Card>

      {previewRows && (
        <Card>
          <CardHeader>
            <CardTitle>Rever e corrigir antes de registar</CardTitle>
            <CardDescription>
              Edite os campos directamente na tabela. Linhas sem leitura actual
              continuam a guardar o cliente e o contador, mas não criam leitura
              nem factura.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {!canConfirm && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>
                  Linhas a corrigir:{" "}
                  {rowErrors
                    .flatMap((error, index) =>
                      error ? [previewRows[index].rowNumber] : [],
                    )
                    .join(", ") || "verifique a tabela"}
                  . Corrija os erros bloqueantes. Avisos de leitura ausente ou
                  inferior à anterior ficam visíveis, mas não impedem gravar os
                  dados do cliente e do contador.
                </AlertDescription>
              </Alert>
            )}
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Linha</TableHead>
                    <TableHead>Zona</TableHead>
                    <TableHead>Nome do cliente</TableHead>
                    <TableHead>Nº do contador (código)</TableHead>
                    <TableHead>Leitura anterior</TableHead>
                    <TableHead>Leitura actual</TableHead>
                    <TableHead>Tratamento da leitura</TableHead>
                    <TableHead>Consumo</TableHead>
                    <TableHead>Situação / observação do Excel</TableHead>
                    <TableHead>Validação</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {previewRows.map((row, index) => {
                    const error = rowErrors[index];
                    const previous = parseReading(row.previousReading);
                    const current = parseReading(row.currentReading);
                    const warning = getRowWarning(row);
                    return (
                      <TableRow
                        key={row.rowKey}
                        className={
                          error
                              ? "bg-red-100 outline outline-1 outline-red-300"
                            : row.readingMode === "NO_READING"
                              ? "bg-amber-50"
                              : ""
                        }
                      >
                          <TableCell>
                            <div className="flex flex-col gap-1">
                              <span>{row.rowNumber}</span>
                              {error && (
                                <span className="font-semibold text-red-700">
                                  Corrigir
                                </span>
                              )}
                            </div>
                          </TableCell>
                        <TableCell>
                          <select
                            aria-label={`Zona da linha ${row.rowNumber}`}
                            value={row.zone}
                            onChange={(event) =>
                              updateRow(row.rowKey, "zone", event.target.value as Zone)
                            }
                            className="h-9 rounded-md border border-input bg-background px-2 text-sm"
                          >
                            <option value="A">Zona A</option>
                            <option value="B">Zona B</option>
                          </select>
                        </TableCell>
                        <TableCell>
                          <Input
                            aria-label={`Nome do cliente da linha ${row.rowNumber}`}
                            value={row.clientName}
                            onChange={(event) =>
                              updateRow(row.rowKey, "clientName", event.target.value)
                            }
                            className="min-w-48"
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            aria-label={`Número do contador da linha ${row.rowNumber}`}
                            value={row.meterNumber}
                            onChange={(event) =>
                              updateRow(row.rowKey, "meterNumber", event.target.value)
                            }
                            className="min-w-36"
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            aria-label={`Leitura anterior da linha ${row.rowNumber}`}
                            inputMode="decimal"
                            value={row.previousReading}
                            disabled={row.readingMode === "INITIAL"}
                            onChange={(event) =>
                              updateRow(row.rowKey, "previousReading", event.target.value)
                            }
                            className="min-w-32"
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            aria-label={`Leitura actual da linha ${row.rowNumber}`}
                            inputMode="decimal"
                            value={row.currentReading}
                            onChange={(event) =>
                              updateRow(row.rowKey, "currentReading", event.target.value)
                            }
                            className="min-w-32"
                          />
                        </TableCell>
                        <TableCell>
                          <select
                            aria-label={`Tratamento da leitura da linha ${row.rowNumber}`}
                            value={row.readingMode}
                            onChange={(event) =>
                              updateReadingMode(row.rowKey, event.target.value)
                            }
                            className="h-9 min-w-40 rounded-md border border-input bg-background px-2 text-sm"
                          >
                            <option value="REGULAR">Leitura normal</option>
                            <option value="INITIAL">Primeira leitura</option>
                            <option value="NO_READING">Sem leitura</option>
                          </select>
                        </TableCell>
                        <TableCell>
                          {previous !== null && current !== null && current >= previous
                            ? (current - previous).toLocaleString("pt-MZ")
                            : "—"}
                        </TableCell>
                        <TableCell className="min-w-56">
                          {row.excelSituation && (
                            <div>
                              <span className="font-medium">Situação: </span>
                              {row.excelSituation}
                            </div>
                          )}
                          {row.excelObservation && (
                            <div className="text-red-700">
                              <span className="font-medium">Observação: </span>
                              {row.excelObservation}
                            </div>
                          )}
                          {!row.excelSituation && !row.excelObservation && "—"}
                        </TableCell>
                        <TableCell>
                          {error ? (
                            <span className="text-sm font-medium text-red-700">{error}</span>
                          ) : warning ? (
                            <span className="text-sm font-medium text-red-700">
                              {warning}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-sm text-green-700">
                              <Check className="h-4 w-4" />
                              Pronto
                            </span>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
            <div className="flex justify-end">
              <Button
                type="button"
                disabled={!canConfirm || isImporting || isPreviewing}
                onClick={handleConfirm}
              >
                {isImporting
                  ? "A registar..."
                  : `Confirmar e registar ${previewRows.length} contadores`}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
