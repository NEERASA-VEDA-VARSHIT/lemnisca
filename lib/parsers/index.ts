import { isAiEnabled, type AiProvider } from "@/lib/ai/client";
import { extractFromUpload } from "@/lib/ai/extract";
import type {
  Experiment,
  Measurement,
  Sample,
  SuggestionItemPayload,
  SuggestionPayload,
} from "@/lib/db/types";
import { getExtension } from "@/lib/storage/storage";
import { parseArwContent } from "./arw";
import { parseCsvContent, type ParsedCsvTable } from "./csv";
import { matchMeasurement } from "./paste";
import { parseXlsxContent } from "./xlsx";

export interface FileParser {
  canRead(filename: string, mime?: string | null): boolean;
  parse(content: string | Uint8Array): ParsedCsvTable;
}

export interface ColumnMapping {
  sampleCol: number;
  measurementCol: number;
  valueCol: number;
  dilutionCol: number | null;
  unitCol: number | null;
  noteCol: number | null;
}

function findColIndex(headers: string[], candidates: string[]): number {
  const lower = headers.map((h) => h.trim().toLowerCase());
  for (const candidate of candidates) {
    const idx = lower.indexOf(candidate);
    if (idx >= 0) return idx;
  }
  return -1;
}

export function inferColumnMapping(headers: string[]): ColumnMapping {
  const sampleIdx = findColIndex(headers, [
    "sample",
    "sample_id",
    "sample id",
    "sample_label",
    "sample label",
    "label",
  ]);
  const measIdx = findColIndex(headers, [
    "measurement",
    "analyte",
    "metric",
    "parameter",
  ]);
  const valIdx = findColIndex(headers, [
    "value",
    "raw_value",
    "raw value",
    "reading",
    "result",
    "concentration",
  ]);
  const dilIdx = findColIndex(headers, ["dilution", "df", "dilution_factor"]);
  const unitIdx = findColIndex(headers, ["unit", "units"]);
  const noteIdx = findColIndex(headers, ["note", "notes", "comment"]);

  return {
    sampleCol: sampleIdx >= 0 ? sampleIdx : 0,
    measurementCol:
      measIdx >= 0 ? measIdx : Math.min(1, Math.max(0, headers.length - 1)),
    valueCol:
      valIdx >= 0 ? valIdx : Math.min(2, Math.max(0, headers.length - 1)),
    dilutionCol: dilIdx >= 0 ? dilIdx : null,
    unitCol: unitIdx >= 0 ? unitIdx : null,
    noteCol: noteIdx >= 0 ? noteIdx : null,
  };
}

export function buildSuggestionsFromTable(input: {
  headers: string[];
  rows: string[][];
  mapping?: ColumnMapping;
  samples: Pick<Sample, "id" | "label">[];
  measurements: Measurement[];
  sourcePrefix?: string;
}): { mapping: ColumnMapping; items: SuggestionItemPayload[] } {
  const mapping = input.mapping ?? inferColumnMapping(input.headers);
  const sampleByLabel = new Map<string, Pick<Sample, "id" | "label">>();
  for (const s of input.samples) {
    sampleByLabel.set(s.label, s);
  }

  const seenCells = new Map<string, number>();
  const items: SuggestionItemPayload[] = [];

  for (let i = 0; i < input.rows.length; i++) {
    const row = input.rows[i];
    const getCol = (idx: number | null) =>
      idx !== null && idx >= 0 && idx < row.length ? (row[idx] ?? "").trim() : "";

    const sampleLabel = getCol(mapping.sampleCol) || null;
    const measInput = getCol(mapping.measurementCol) || null;
    const valueInput = getCol(mapping.valueCol);
    const dilutionInput = getCol(mapping.dilutionCol);
    const unitInput = getCol(mapping.unitCol);
    const noteInput = getCol(mapping.noteCol) || null;

    const warnings: string[] = [];
    const matchedSample = sampleLabel ? sampleByLabel.get(sampleLabel) ?? null : null;
    const matchedMeas = measInput
      ? matchMeasurement(measInput, input.measurements)
      : null;

    if (!sampleLabel) {
      warnings.push("Empty sample identifier");
    } else if (!matchedSample) {
      warnings.push(`Unmatched sample "${sampleLabel}" — select a sample manually`);
    }

    if (!measInput) {
      warnings.push("Empty measurement name");
    } else if (!matchedMeas) {
      warnings.push(`Unmatched measurement "${measInput}"`);
    }

    let rawValue: number | null = null;
    let valueText: string | null = null;
    if (!valueInput) {
      warnings.push("Empty value");
    } else if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(valueInput)) {
      rawValue = Number(valueInput);
    } else {
      valueText = valueInput;
      warnings.push(`Non-numeric reading "${valueInput}"`);
    }

    let dilution = 1;
    if (dilutionInput) {
      const d = Number(dilutionInput);
      if (Number.isNaN(d) || d <= 0) {
        warnings.push(`Invalid dilution "${dilutionInput}", defaulted to 1`);
      } else {
        dilution = d;
      }
    }

    if (matchedSample && matchedMeas) {
      const key = `${matchedSample.id}:${matchedMeas.id}`;
      const prevLine = seenCells.get(key);
      if (prevLine !== undefined) {
        warnings.push(`Duplicate cell in file (also on row ${prevLine})`);
      } else {
        seenCells.set(key, i + 2);
      }
    }

    const canConfirm = Boolean(
      matchedSample && matchedMeas && (rawValue !== null || valueText !== null)
    );

    items.push({
      rowIndex: i + 2,
      sourceLocation: `${input.sourcePrefix ?? "Row"} ${i + 2}`,
      extractedSampleLabel: sampleLabel,
      extractedMeasurement: measInput,
      rawValue,
      valueText,
      dilution,
      unit: unitInput || matchedMeas?.unit || null,
      note: noteInput,
      proposedSampleId: matchedSample?.id ?? null,
      proposedMeasurementId: matchedMeas?.id ?? null,
      warnings,
      decision: canConfirm ? "confirm" : "skip",
    });
  }

  return { mapping, items };
}

const AI_READABLE_EXTENSIONS = new Set([".pdf", ".png", ".jpg", ".jpeg"]);

function defaultMimeForExt(ext: string): string {
  switch (ext) {
    case ".pdf":
      return "application/pdf";
    case ".png":
      return "image/png";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    default:
      return "application/octet-stream";
  }
}

export async function parseUploadToSuggestionPayload(input: {
  filename: string;
  mime?: string | null;
  bytes: Uint8Array;
  samples: Sample[];
  measurements: Measurement[];
  experiment?: Pick<Experiment, "code" | "name" | "human_summary">;
  requestedSheet?: string;
  mappingOverride?: ColumnMapping;
  aiProvider?: AiProvider;
}): Promise<{ payload: SuggestionPayload; model: string | null; parseError: string | null }> {
  const ext = getExtension(input.filename);

  try {
    if (ext === ".csv" || ext === ".tsv" || ext === ".txt") {
      const text = new TextDecoder("utf-8").decode(input.bytes);
      const parsed = parseCsvContent(text);
      const { mapping, items } = buildSuggestionsFromTable({
        headers: parsed.headers,
        rows: parsed.rows,
        mapping: input.mappingOverride,
        samples: input.samples,
        measurements: input.measurements,
        sourcePrefix: "Row",
      });

      return {
        payload: {
          kind: "table",
          parser: "csv",
          headers: parsed.headers,
          previewRows: parsed.rows.slice(0, 50),
          mapping,
          items,
        },
        model: null,
        parseError: null,
      };
    }

    if (ext === ".xlsx") {
      const parsed = await parseXlsxContent(input.bytes, input.requestedSheet);
      const { mapping, items } = buildSuggestionsFromTable({
        headers: parsed.headers,
        rows: parsed.rows,
        mapping: input.mappingOverride,
        samples: input.samples,
        measurements: input.measurements,
        sourcePrefix: `${parsed.selectedSheet} row`,
      });

      return {
        payload: {
          kind: "table",
          parser: "xlsx",
          sheetNames: parsed.sheetNames,
          selectedSheet: parsed.selectedSheet,
          headers: parsed.headers,
          previewRows: parsed.rows.slice(0, 50),
          mapping,
          items,
        },
        model: null,
        parseError: null,
      };
    }

    if (ext === ".arw") {
      const summary = parseArwContent(input.bytes);
      return {
        payload: {
          kind: "arw_signal",
          parser: "arw-metadata",
          arwMeta: summary.metadata,
          note: `Waters Empower ARW raw chromatogram (${summary.dataPointCount} signal points). Concentrations are not auto-calculated; enter confirmed values manually.`,
          items: [],
        },
        model: null,
        parseError: null,
      };
    }

    if (AI_READABLE_EXTENSIONS.has(ext)) {
      const aiActive = input.aiProvider ? input.aiProvider.isEnabled() : isAiEnabled();
      if (!aiActive) {
        return {
          payload: {
            kind: "manual_only",
            parser: "ai-disabled",
            note: "AI extraction is disabled (AI_ENABLED=false). Original file is preserved; download or view it and enter results manually.",
            items: [],
          },
          model: null,
          parseError: null,
        };
      }

      const aiRes = await extractFromUpload({
        experiment: input.experiment ?? {
          code: "EXP",
          name: "Experiment",
          human_summary: null,
        },
        filename: input.filename,
        mime: input.mime || defaultMimeForExt(ext),
        bytes: input.bytes,
        samples: input.samples,
        measurements: input.measurements,
        provider: input.aiProvider,
      });

      return {
        payload: aiRes.payload,
        model: aiRes.model,
        parseError: null,
      };
    }

    return {
      payload: {
        kind: "manual_only",
        parser: "none",
        note: `Original ${ext || "file"} stored. Use manual entry to record values.`,
        items: [],
      },
      model: null,
      parseError: null,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to parse file.";
    return {
      payload: {
        kind: "manual_only",
        parser: ext || "unknown",
        note: `Could not auto-extract file: ${message}. Original is preserved for download, retry, and manual entry.`,
        items: [],
      },
      model: null,
      parseError: message,
    };
  }
}
