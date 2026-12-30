import { readFileSync } from "node:fs";
import path from "node:path";
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import type { Measurement, Sample } from "@/lib/db/types";
import { buildSheet } from "@/lib/domain/sheet";
import { exportExperimentCsv } from "@/lib/export/csv";
import { exportExperimentXlsx } from "@/lib/export/xlsx";
import { parseUploadToSuggestionPayload } from "@/lib/parsers";
import { parseArwContent } from "@/lib/parsers/arw";
import {
  buildUploadStoragePath,
  MAX_UPLOAD_BYTES,
  validateUploadInput,
} from "@/lib/storage/storage";

const SAMPLES: Sample[] = [
  {
    id: "s-41",
    experiment_id: "e-1",
    label: "4.1",
    vessel: "F1",
    sampled_at: "2026-12-01T04:30:00Z",
    extra: {},
  },
  {
    id: "s-410",
    experiment_id: "e-1",
    label: "4.10",
    vessel: "F1",
    sampled_at: "2026-12-01T10:30:00Z",
    extra: {},
  },
];

const MEASUREMENTS: Measurement[] = [
  {
    id: "m-od",
    name: "OD600",
    unit: "AU",
    aliases: ["OD"],
    contact_id: null,
    due_hours: 24,
  },
];

describe("Phase 4 upload validation (5 MB limit, types, filenames)", () => {
  it("accepts valid files up to 5 MB and rejects >5 MB, empty, traversal, and disallowed types", () => {
    expect(
      validateUploadInput({
        filename: "run_01.csv",
        mime: "text/csv",
        sizeBytes: MAX_UPLOAD_BYTES,
      }).ok
    ).toBe(true);

    const tooBig = validateUploadInput({
      filename: "huge.csv",
      mime: "text/csv",
      sizeBytes: MAX_UPLOAD_BYTES + 1,
    });
    expect(tooBig.ok).toBe(false);

    expect(
      validateUploadInput({
        filename: "empty.csv",
        mime: "text/csv",
        sizeBytes: 0,
      }).ok
    ).toBe(false);

    expect(
      validateUploadInput({
        filename: "../secret.csv",
        mime: "text/csv",
        sizeBytes: 100,
      }).ok
    ).toBe(false);

    expect(
      validateUploadInput({
        filename: "payload.exe",
        mime: "application/x-msdownload",
        sizeBytes: 100,
      }).ok
    ).toBe(false);

    // Browsers frequently report .arw files as image/arw or image/x-sony-arw
    expect(
      validateUploadInput({
        filename: "RawData012768.arw",
        mime: "image/arw",
        sizeBytes: 21700,
      }).ok
    ).toBe(true);
    expect(
      validateUploadInput({
        filename: "RawData012768.arw",
        mime: "image/x-sony-arw",
        sizeBytes: 21700,
      }).ok
    ).toBe(true);
    expect(
      validateUploadInput({
        filename: "photo.png",
        mime: "image/arw",
        sizeBytes: 1000,
      }).ok
    ).toBe(false);

    expect(buildUploadStoragePath("exp-1", "up-1", "run 1.csv")).toBe(
      "experiments/exp-1/up-1/run 1.csv"
    );
  });
});

describe("Phase 4 CSV, XLSX, ARW parsing and fallback behavior", () => {
  it("parses CSV without guessing unknown samples and warns on duplicates", async () => {
    const csv = [
      "sample,measurement,value,dilution",
      "4.1,OD,0.5,2",
      "4.1,OD600,0.6,2",
      "4.99,OD600,0.7,1",
    ].join("\n");

    const { payload, parseError } = await parseUploadToSuggestionPayload({
      filename: "batch.csv",
      bytes: new TextEncoder().encode(csv),
      samples: SAMPLES,
      measurements: MEASUREMENTS,
    });

    expect(parseError).toBeNull();
    expect(payload.kind).toBe("table");
    expect(payload.items).toHaveLength(3);
    expect(payload.items[0].proposedSampleId).toBe("s-41");
    expect(payload.items[1].warnings.some((w) => w.includes("Duplicate"))).toBe(true);
    expect(payload.items[2].proposedSampleId).toBeNull();
    expect(payload.items[2].decision).toBe("skip");
  });

  it("parses multi-sheet XLSX with exceljs and falls back safely on corrupt XLSX", async () => {
    const wb = new ExcelJS.Workbook();
    const s1 = wb.addWorksheet("Summary");
    s1.addRow(["Note", "Info"]);
    s1.addRow(["Batch", "Demo"]);

    const s2 = wb.addWorksheet("Readings");
    s2.addRow(["sample_label", "measurement", "value", "dilution"]);
    s2.addRow(["4.10", "OD600", 0.88, 1]);

    const buf = new Uint8Array((await wb.xlsx.writeBuffer()) as ArrayBuffer);

    const { payload, parseError } = await parseUploadToSuggestionPayload({
      filename: "plate.xlsx",
      bytes: buf,
      samples: SAMPLES,
      measurements: MEASUREMENTS,
      requestedSheet: "Readings",
    });

    expect(parseError).toBeNull();
    expect(payload.sheetNames).toEqual(["Summary", "Readings"]);
    expect(payload.selectedSheet).toBe("Readings");
    expect(payload.items[0].proposedSampleId).toBe("s-410");
    expect(payload.items[0].rawValue).toBe(0.88);

    // Corrupt XLSX preserves original with manual fallback + error
    const bad = await parseUploadToSuggestionPayload({
      filename: "corrupt.xlsx",
      bytes: new TextEncoder().encode("not a real zip workbook"),
      samples: SAMPLES,
      measurements: MEASUREMENTS,
    });
    expect(bad.parseError).not.toBeNull();
    expect(bad.payload.kind).toBe("manual_only");
    expect(bad.payload.items).toEqual([]);
  });

  it("inspects synthetic Waters Empower CR-delimited ARW metadata without fabricating concentrations", async () => {
    const syntheticArw = [
      '"Det. Units"\t"Channel"\t"Injection Id"\t"SampleName"',
      '"MV"\t"410"\t1001\t"4.1"',
      "0.01\t0.12",
      "0.02\t0.34",
    ].join("\r");

    const bytes = new TextEncoder().encode(syntheticArw);
    const summary = parseArwContent(bytes);
    expect(summary.format).toBe("Waters Empower ARW");
    expect(summary.metadata.SampleName).toBe("4.1");
    expect(summary.dataPointCount).toBe(2);

    const { payload, parseError } = await parseUploadToSuggestionPayload({
      filename: "demo.arw",
      bytes,
      samples: SAMPLES,
      measurements: MEASUREMENTS,
    });
    expect(parseError).toBeNull();
    expect(payload.kind).toBe("arw_signal");
    expect(payload.items).toEqual([]);
  });
});

describe("Phase 4 CSV and XLSX exports", () => {
  it("exports confirmed results only with provenance links and exact text labels", async () => {
    const sheet = buildSheet({
      experiment: { id: "e-1", owner_id: null },
      samples: SAMPLES,
      measurements: MEASUREMENTS,
      results: [
        {
          id: "r-1",
          sample_id: "s-41",
          measurement_id: "m-od",
          raw_value: 0.5,
          dilution: 2,
          value: 1.0,
          value_text: null,
          unit: "AU",
          upload_id: "up-123",
          is_primary: true,
          flagged: false,
          extra: {},
          created_by: null,
          created_at: "2026-12-01T05:00:00Z",
        },
      ],
      expectations: [],
      profiles: [],
      now: "2026-12-02T00:00:00Z",
    });

    const csv = exportExperimentCsv({ code: "E001", name: "Demo" }, sheet);
    expect(csv).toContain("4.1");
    expect(csv).toContain("4.10");
    expect(csv).toContain("1,done");

    const xlsxBytes = await exportExperimentXlsx({
      experiment: { id: "e-1", code: "E001", name: "Demo" },
      sheet,
      origin: "https://lab.example.com",
    });

    const readBack = new ExcelJS.Workbook();
    await readBack.xlsx.load(Buffer.from(xlsxBytes) as unknown as ExcelJS.Buffer);
    const sheetWs = readBack.getWorksheet("Experiment Sheet");
    const provWs = readBack.getWorksheet("Provenance");
    expect(sheetWs).toBeDefined();
    expect(provWs).toBeDefined();

    const cellVal = sheetWs!.getRow(2).getCell(4).value as { hyperlink?: string };
    expect(cellVal.hyperlink).toBe("https://lab.example.com/review/up-123");
  });

  it("allows editing, adding calibrated reading rows, and 1-click file-only confirmation in ReviewPanel & UploadList", () => {
    const reviewSrc = readFileSync(
      path.resolve(process.cwd(), "components/review/review-panel.tsx"),
      "utf8"
    );
    expect(reviewSrc).toContain("canEditRows");
    expect(reviewSrc).toContain("makeBlankRow");
    expect(reviewSrc).toContain("+ Add row");
    expect(reviewSrc).toContain("confirmUploadSuggestions");
    expect(reviewSrc).toContain("confirmUploadFileOnly");
    expect(reviewSrc).toContain("Confirm file (no values)");
    expect(reviewSrc).toContain("unitInput");

    const uploadListSrc = readFileSync(
      path.resolve(process.cwd(), "components/upload/upload-list.tsx"),
      "utf8"
    );
    expect(uploadListSrc).toContain("confirmUploadFileOnly");
    expect(uploadListSrc).toContain("Confirm file");
  });
});
