import ExcelJS from "exceljs";
import type { Experiment } from "@/lib/db/types";
import type { ExperimentSheet } from "@/lib/domain/sheet";
import { formatIst } from "@/lib/domain/time";

export async function exportExperimentXlsx(input: {
  experiment: Pick<Experiment, "id" | "code" | "name">;
  sheet: ExperimentSheet;
  origin?: string;
}): Promise<Uint8Array> {
  const { experiment, sheet, origin = "" } = input;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Lemnisca Lab Data Tracker";
  workbook.created = new Date();

  const ws = workbook.addWorksheet("Experiment Sheet");

  const header = [
    "Sample",
    "Vessel",
    "Sampled At (IST)",
    ...sheet.columns.map((m) => `${m.name}${m.unit ? ` (${m.unit})` : ""}`),
  ];
  const headerRow = ws.addRow(header);
  headerRow.font = { bold: true };

  for (const row of sheet.rows) {
    const rowValues: Array<string | number | null> = [
      row.sample.label,
      row.sample.vessel ?? "",
      row.sample.sampled_at ? formatIst(row.sample.sampled_at) : "Unknown",
    ];

    for (const m of sheet.columns) {
      const cell = row.cells[m.id];
      const r = cell.primaryResult;
      if (!r) {
        rowValues.push(cell.status === "blank" ? "" : `[${cell.status}]`);
      } else if (r.value !== null) {
        rowValues.push(r.value);
      } else {
        rowValues.push(r.value_text ?? "");
      }
    }

    const excelRow = ws.addRow(rowValues);
    // Keep exact text sample labels like "4.1" and "4.10" as strings
    excelRow.getCell(1).numFmt = "@";

    // Add provenance hyperlinks for cells backed by confirmed results
    sheet.columns.forEach((m, idx) => {
      const cell = row.cells[m.id];
      const r = cell.primaryResult;
      if (!r) return;
      const excelCell = excelRow.getCell(4 + idx);
      const targetPath = r.upload_id
        ? `/review/${r.upload_id}`
        : `/experiments/${experiment.id}`;
      const href = origin ? `${origin}${targetPath}` : targetPath;
      excelCell.value = {
        text:
          r.value !== null
            ? String(r.value)
            : r.value_text ?? "",
        hyperlink: href,
        tooltip: r.upload_id
          ? `Source upload ${r.upload_id} (sign-in required)`
          : `Confirmed manual entry #${r.id.slice(0, 8)} (sign-in required)`,
      };
      excelCell.font = { color: { argb: "FF1D4ED8" }, underline: true };
    });
  }

  // Second sheet with source provenance table (confirmed results only)
  const provWs = workbook.addWorksheet("Provenance");
  const provHeader = provWs.addRow([
    "Sample",
    "Measurement",
    "Raw Value",
    "Dilution",
    "Confirmed Value",
    "Unit",
    "Flagged",
    "Source Upload ID",
    "App Link (Sign-in required)",
  ]);
  provHeader.font = { bold: true };

  for (const row of sheet.rows) {
    for (const m of sheet.columns) {
      const r = row.cells[m.id].primaryResult;
      if (!r) continue;
      const linkPath = r.upload_id
        ? `/review/${r.upload_id}`
        : `/experiments/${experiment.id}`;
      const href = origin ? `${origin}${linkPath}` : linkPath;
      const pRow = provWs.addRow([
        row.sample.label,
        m.name,
        r.raw_value ?? "",
        r.dilution,
        r.value !== null ? r.value : r.value_text ?? "",
        r.unit ?? m.unit ?? "",
        r.flagged ? "Yes" : "No",
        r.upload_id ?? "Manual/Paste",
        href,
      ]);
      pRow.getCell(1).numFmt = "@";
      pRow.getCell(9).value = { text: href, hyperlink: href };
      pRow.getCell(9).font = { color: { argb: "FF1D4ED8" }, underline: true };
    }
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return new Uint8Array(buffer as ArrayBuffer);
}
