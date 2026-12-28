import type { Measurement, Sample } from "@/lib/db/types";
import { finalValue } from "@/lib/domain/dilution";

export interface PasteRowDraft {
  lineNumber: number;
  sampleLabel: string;
  sampleId: string | null;
  measurementInput: string;
  measurementId: string | null;
  rawValue: number | null;
  valueText: string | null;
  dilution: number;
  computedValue: number | null;
  unit: string | null;
  note: string | null;
  error: string | null;
}

function splitRow(line: string, delimiter: "\t" | ","): string[] {
  if (delimiter === "\t") {
    return line.split("\t").map((cell) => cell.trim());
  }
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      cells.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function detectDelimiter(lines: string[]): "\t" | "," {
  const first = lines[0] ?? "";
  return first.includes("\t") ? "\t" : ",";
}

const HEADER_ALIASES: Record<string, string> = {
  sample: "sample_label",
  sample_label: "sample_label",
  "sample label": "sample_label",
  label: "sample_label",
  measurement: "measurement",
  analyte: "measurement",
  metric: "measurement",
  parameter: "measurement",
  raw_value: "value",
  raw: "value",
  value: "value",
  reading: "value",
  dilution: "dilution",
  df: "dilution",
  unit: "unit",
  units: "unit",
  note: "note",
  notes: "note",
};

export function matchMeasurement(
  input: string,
  measurements: Measurement[]
): Measurement | null {
  const norm = input.trim().toLowerCase();
  if (!norm) return null;
  return (
    measurements.find((m) => {
      if (m.name.toLowerCase() === norm) return true;
      return m.aliases.some((a) => a.toLowerCase() === norm);
    }) ?? null
  );
}

export function parsePastedResults(
  text: string,
  samples: Pick<Sample, "id" | "label">[],
  measurements: Measurement[]
): PasteRowDraft[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);

  if (lines.length === 0) return [];

  const delimiter = detectDelimiter(lines);
  const firstCells = splitRow(lines[0], delimiter);
  const mappedHeaders = firstCells.map(
    (c) => HEADER_ALIASES[c.toLowerCase()] ?? null
  );
  const hasHeader =
    mappedHeaders.includes("sample_label") ||
    mappedHeaders.includes("measurement") ||
    mappedHeaders.includes("value");

  const startIndex = hasHeader ? 1 : 0;
  const colIndex = {
    sample_label: hasHeader ? mappedHeaders.indexOf("sample_label") : 0,
    measurement: hasHeader ? mappedHeaders.indexOf("measurement") : 1,
    value: hasHeader ? mappedHeaders.indexOf("value") : 2,
    dilution: hasHeader ? mappedHeaders.indexOf("dilution") : 3,
    unit: hasHeader ? mappedHeaders.indexOf("unit") : 4,
    note: hasHeader ? mappedHeaders.indexOf("note") : 5,
  };

  const sampleMap = new Map<string, Pick<Sample, "id" | "label">>();
  for (const s of samples) {
    sampleMap.set(s.label, s);
  }

  const rows: PasteRowDraft[] = [];

  for (let i = startIndex; i < lines.length; i++) {
    const cells = splitRow(lines[i], delimiter);
    const getCell = (idx: number) =>
      idx >= 0 && idx < cells.length ? cells[idx].trim() : "";

    const sampleLabel = getCell(colIndex.sample_label);
    const measurementInput = getCell(colIndex.measurement);
    const valueInput = getCell(colIndex.value);
    const dilutionInput = getCell(colIndex.dilution);
    const unitInput = getCell(colIndex.unit);
    const noteInput = getCell(colIndex.note);

    const matchedSample = sampleLabel ? sampleMap.get(sampleLabel) ?? null : null;
    const matchedMeasurement = matchMeasurement(measurementInput, measurements);

    let rawValue: number | null = null;
    let valueText: string | null = null;
    let dilution = 1;
    const errors: string[] = [];

    if (!sampleLabel) {
      errors.push("Missing sample label");
    } else if (!matchedSample) {
      errors.push(`Unknown sample "${sampleLabel}"`);
    }

    if (!measurementInput) {
      errors.push("Missing measurement");
    } else if (!matchedMeasurement) {
      errors.push(`Unknown measurement "${measurementInput}"`);
    }

    if (!valueInput) {
      errors.push("Missing value");
    } else if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(valueInput)) {
      rawValue = Number(valueInput);
    } else {
      valueText = valueInput;
    }

    if (dilutionInput) {
      const parsedDilution = Number(dilutionInput);
      if (Number.isNaN(parsedDilution) || parsedDilution <= 0) {
        errors.push(`Invalid dilution "${dilutionInput}"`);
      } else {
        dilution = parsedDilution;
      }
    }

    const unit = unitInput || matchedMeasurement?.unit || null;

    rows.push({
      lineNumber: i + 1,
      sampleLabel,
      sampleId: matchedSample?.id ?? null,
      measurementInput,
      measurementId: matchedMeasurement?.id ?? null,
      rawValue,
      valueText,
      dilution,
      computedValue: finalValue(rawValue, dilution),
      unit,
      note: noteInput || null,
      error: errors.length > 0 ? errors.join("; ") : null,
    });
  }

  return rows;
}
