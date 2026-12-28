/**
 * Waters Empower 3 ASCII raw chromatogram (.arw) metadata reader.
 *
 * Inspected format from representative local .arw file:
 * - CR (\r) line endings, tab-separated (\t) fields.
 * - Row 1: quoted metadata field names (e.g., "Det. Units", "Channel", "Injection Id", "SampleName", "Source S/W Info").
 * - Row 2: metadata values corresponding to Row 1.
 * - Rows 3+: raw chromatogram time-series pairs (`time_min \t signal`).
 *
 * Because .arw files contain raw detector signal (e.g. MV), not calibrated analyte
 * concentrations, we extract metadata for provenance and preserve manual entry.
 */

export interface ParsedArwSummary {
  format: "Waters Empower ARW";
  metadata: Record<string, string>;
  dataPointCount: number;
}

function unquote(cell: string): string {
  const trimmed = cell.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function parseArwContent(rawBytes: Uint8Array): ParsedArwSummary {
  const text = new TextDecoder("utf-8").decode(rawBytes).replace(/^\uFEFF/, "");
  const lines = text
    .split(/\r\n|\r|\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    throw new Error("Unrecognized .arw file: expected header and metadata rows.");
  }

  const headerFields = lines[0].split("\t").map(unquote);
  const valueFields = lines[1].split("\t").map(unquote);

  const looksLikeEmpower =
    headerFields.includes("Det. Units") ||
    headerFields.includes("Channel") ||
    headerFields.includes("Injection Id") ||
    headerFields.includes("SampleName");

  if (!looksLikeEmpower) {
    throw new Error(
      "Unrecognized .arw format: preserve original and enter results manually."
    );
  }

  const metadata: Record<string, string> = {};
  for (let i = 0; i < headerFields.length; i++) {
    const key = headerFields[i];
    const val = valueFields[i] ?? "";
    if (key && val) {
      metadata[key] = val;
    }
  }

  const dataPointCount = Math.max(0, lines.length - 2);

  return {
    format: "Waters Empower ARW",
    metadata,
    dataPointCount,
  };
}
