import ExcelJS from "exceljs";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { getRequestCompanyId, hasCompanyRoleAccess } from "@/lib/super-admin-company";
import {
  getCurrentMaputoMonth,
  getMaputoMonthRange,
} from "@/lib/maputo-month";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

export async function GET(request: Request) {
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

    const requestedMonth = new URL(request.url).searchParams.get("month");
    const month = requestedMonth ?? getCurrentMaputoMonth();
    const range = getMaputoMonthRange(month);
    if (!range || month > getCurrentMaputoMonth()) {
      return NextResponse.json(
        { error: "Seleccione um mês válido, até ao mês actual." },
        { status: 400 },
      );
    }

    const meters = await prisma.meter.findMany({
      where: {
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
      orderBy: { meterNumber: "asc" },
      select: {
        meterNumber: true,
        lastReading: true,
        contract: {
          select: {
            contractNumber: true,
            client: { select: { name: true } },
          },
        },
      },
    });

    const workbook = new ExcelJS.Workbook();
    workbook.creator = "AquaFlow";
    workbook.subject = `Leituras de ${range.label}`;

    const worksheet = workbook.addWorksheet("Leituras");
    worksheet.columns = [
      { header: "Número do contador", key: "meterNumber", width: 24 },
      { header: "Cliente", key: "clientName", width: 34 },
      { header: "Contrato", key: "contractNumber", width: 14 },
      { header: "Leitura anterior (m³)", key: "previousReading", width: 23 },
      { header: "Leitura actual (m³)", key: "reading", width: 22 },
    ];
    worksheet.views = [{ state: "frozen", ySplit: 1 }];
    worksheet.autoFilter = "A1:E1";
    worksheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    worksheet.getRow(1).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF1677A6" },
    };
    worksheet.getColumn(1).numFmt = "@";
    worksheet.getColumn(4).numFmt = "0.000";
    worksheet.getColumn(5).numFmt = "0.000";

    for (const meter of meters) {
      worksheet.addRow({
        meterNumber: meter.meterNumber,
        clientName: meter.contract.client.name,
        contractNumber: meter.contract.contractNumber,
        previousReading: Number(meter.lastReading),
        reading: null,
      });
    }

    const instructions = workbook.addWorksheet("Instruções");
    instructions.addRows([
      ["Mês do modelo (YYYY-MM)", month],
      ["Mês", range.label],
      ["Como preencher", "Preencha apenas a coluna “Leitura actual (m³)”."],
      ["Importante", "Não altere o número do contador nem os dados do cliente."],
      ["Leituras vazias", "Linhas sem leitura serão ignoradas."],
      ["Data registada", "No mês actual usa-se a data do carregamento; num mês anterior, o último dia desse mês."],
      ["Facturação", "O carregamento regista leituras, mas não cria facturas."],
    ]);
    instructions.getColumn(1).width = 22;
    instructions.getColumn(2).width = 76;
    instructions.getColumn(1).font = { bold: true };

    const file = await workbook.xlsx.writeBuffer();
    return new Response(file, {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="leituras-${month}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("Error generating meter readings template:", error);
    return NextResponse.json(
      { error: "Não foi possível gerar o modelo de leituras." },
      { status: 500 },
    );
  }
}
