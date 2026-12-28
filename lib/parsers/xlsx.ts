import ExcelJS from "exceljs";

export interface ParsedXlsxTable {
  sheetNames: string[];
  selectedSheet: string;
  headers: string[];
  rows: string[][];
}

const MAX_PARSED_ROWS = 2000;
const MAX_PARSED_COLS = 50;

function cellToString(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === "object") {
    if ("text" in value && typeof value.text === "string") {
      return value.text.trim();
    }
    if ("result" in value && value.result !== undefined && value.result !== null) {
      return cellToString(value.result as ExcelJS.CellValue);
    }
    if ("richText" in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text).join("").trim();
    }
  }
  return String(value).trim();
}

export async function parseXlsxContent(
  bytes: Uint8Array,
  requestedSheet?: string
): Promise<ParsedXlsxTable> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.from(bytes) as unknown as ExcelJS.Buffer);

  const sheetNames = workbook.worksheets.map((ws) => ws.name);
  if (sheetNames.length === 0) {
    throw new Error("Workbook contains no worksheets.");
  }

  const selectedSheet =
    requestedSheet && sheetNames.includes(requestedSheet)
      ? requestedSheet
      : sheetNames[0];

  const worksheet = workbook.getWorksheet(selectedSheet);
  if (!worksheet) {
    throw new Error(`Worksheet "${selectedSheet}" not found.`);
  }

  const allRows: string[][] = [];
  const colLimit = Math.min(worksheet.columnCount || MAX_PARSED_COLS, MAX_PARSED_COLS);

  worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber > MAX_PARSED_ROWS) return;
    const cells: string[] = [];
    for (let c = 1; c <= colLimit; c++) {
      cells.push(cellToString(row.getCell(c).value));
    }
    if (cells.some((cell) => cell.length > 0)) {
      allRows.push(cells);
    }
  });

  if (allRows.length === 0) {
    throw new Error(`Sheet "${selectedSheet}" has no non-empty rows.`);
  }

  const maxCols = Math.max(...allRows.map((r) => r.length));
  const padded = allRows.map((r) => {
    const copy = [...r];
    while (copy.length < maxCols) copy.push("");
    return copy;
  });

  const headers = padded[0].map((h, i) => h || `Column ${i + 1}`);
  const rows = padded.slice(1);

  if (rows.length === 0) {
    throw new Error(`Sheet "${selectedSheet}" has headers only and no data rows.`);
  }

  return {
    sheetNames,
    selectedSheet,
    headers,
    rows,
  };
}
