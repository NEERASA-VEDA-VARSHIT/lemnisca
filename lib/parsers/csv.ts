import type { FileParser } from "./index";

export interface ParsedCsvTable {
  headers: string[];
  rows: string[][];
  delimiter: "," | "\t";
}

function splitDelimitedLine(line: string, delimiter: "," | "\t"): string[] {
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

export function parseCsvContent(rawText: string): ParsedCsvTable {
  const clean = rawText.replace(/^\uFEFF/, "");
  const lines = clean
    .split(/\r\n|\n|\r/)
    .filter((l) => l.trim().length > 0);

  if (lines.length === 0) {
    throw new Error("CSV file has no rows.");
  }

  const delimiter: "," | "\t" = lines[0].includes("\t") ? "\t" : ",";
  const parsedLines = lines.map((l) => splitDelimitedLine(l, delimiter));

  const headers = parsedLines[0].map((h, idx) => h || `Column ${idx + 1}`);
  const rows = parsedLines.slice(1);

  if (rows.length === 0) {
    throw new Error("CSV file contains headers only and no data rows.");
  }

  return { headers, rows, delimiter };
}

export const csvParser: FileParser = {
  canRead(filename, mime) {
    const lower = filename.toLowerCase();
    return (
      lower.endsWith(".csv") ||
      lower.endsWith(".tsv") ||
      mime === "text/csv" ||
      mime === "text/tab-separated-values"
    );
  },
  parse(content) {
    const text =
      typeof content === "string"
        ? content
        : new TextDecoder("utf-8").decode(content);
    return parseCsvContent(text);
  },
};
