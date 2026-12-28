import type { Experiment } from "@/lib/db/types";
import type { ExperimentSheet } from "@/lib/domain/sheet";
import { formatIst } from "@/lib/domain/time";

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function exportExperimentCsv(
  experiment: Pick<Experiment, "code" | "name">,
  sheet: ExperimentSheet
): string {
  const header = [
    "Experiment",
    "Sample",
    "Vessel",
    "Sampled At (IST)",
    ...sheet.columns.flatMap((m) => [
      `${m.name}${m.unit ? ` (${m.unit})` : ""}`,
      `${m.name} Status`,
    ]),
  ];

  const lines: string[] = [header.map(escapeCsvCell).join(",")];

  for (const row of sheet.rows) {
    const cells: string[] = [
      experiment.code,
      row.sample.label,
      row.sample.vessel ?? "",
      row.sample.sampled_at ? formatIst(row.sample.sampled_at) : "Unknown",
    ];

    for (const m of sheet.columns) {
      const cell = row.cells[m.id];
      const r = cell.primaryResult;
      const valStr = r
        ? r.value !== null
          ? String(r.value)
          : r.value_text ?? ""
        : "";
      cells.push(valStr, cell.status);
    }

    lines.push(cells.map(escapeCsvCell).join(","));
  }

  return lines.join("\r\n");
}
