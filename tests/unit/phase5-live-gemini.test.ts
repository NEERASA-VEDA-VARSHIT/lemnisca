import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isAiEnabled } from "@/lib/ai/client";
import { extractFromUpload } from "@/lib/ai/extract";
import { generateAiSummary } from "@/lib/ai/summary";
import type {
  Experiment,
  ExpectationRow,
  Measurement,
  Profile,
  ResultRow,
  Sample,
  UploadRow,
} from "@/lib/db/types";

function loadLocalEnv() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (fs.existsSync(envPath) && typeof process.loadEnvFile === "function") {
    process.loadEnvFile(envPath);
  }
}

loadLocalEnv();

/**
 * Builds a minimal, valid single-page PDF containing only made-up test text.
 */
function buildSyntheticPdf(lines: string[]): Uint8Array {
  const escaped = lines
    .map((line, i) => {
      const safe = line.replace(/[()\\]/g, "\\$&");
      return i === 0 ? `(${safe}) Tj` : `0 -18 Td (${safe}) Tj`;
    })
    .join("\n");

  const stream = `BT\n/F1 12 Tf\n50 750 Td\n${escaped}\nET\n`;
  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n",
    `4 0 obj\n<< /Length ${Buffer.byteLength(stream, "utf8")} >>\nstream\n${stream}endstream\nendobj\n`,
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
  ];

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, "utf8"));
    pdf += obj;
  }
  const xrefPos = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}

const EXPERIMENT: Experiment = {
  id: "11111111-1111-4111-8111-111111111111",
  project_id: "22222222-2222-4222-8222-222222222222",
  code: "E999",
  name: "Synthetic Shake Flask Demo",
  owner_id: "33333333-3333-4333-8333-333333333333",
  human_summary: "Made-up evaluation run for AI overview and PDF extraction.",
  created_at: "2026-12-01T00:00:00Z",
};

const PROFILES: Profile[] = [
  { id: "33333333-3333-4333-8333-333333333333", name: "Maya Admin", role: "admin" },
];

const SAMPLES: Sample[] = [
  {
    id: "44444444-4444-4444-8444-444444444441",
    experiment_id: EXPERIMENT.id,
    label: "4.1",
    vessel: "Flask-A",
    sampled_at: "2026-12-01T04:30:00Z",
    extra: {},
  },
  {
    id: "44444444-4444-4444-8444-444444444442",
    experiment_id: EXPERIMENT.id,
    label: "4.10",
    vessel: "Flask-A",
    sampled_at: "2026-12-01T10:30:00Z",
    extra: {},
  },
];

const MEASUREMENTS: Measurement[] = [
  {
    id: "55555555-5555-4555-8555-555555555551",
    name: "OD600",
    unit: "AU",
    aliases: ["OD"],
    contact_id: PROFILES[0].id,
    due_hours: 24,
  },
  {
    id: "55555555-5555-4555-8555-555555555552",
    name: "Glucose",
    unit: "g/L",
    aliases: ["Glc"],
    contact_id: PROFILES[0].id,
    due_hours: 24,
  },
];

describe("Phase 5 live Gemini integration (made-up data only)", () => {
  const liveReady = isAiEnabled();

  it.skipIf(!liveReady)(
    "extractFromUpload parses a synthetic PDF via Gemini without guessing unknown aliases",
    async () => {
      const pdfBytes = buildSyntheticPdf([
        "Synthetic External Lab Report",
        "Sample: 4.1 | Measurement: OD600 | Reading: 0.62 | Dilution: 2 | Unit: AU",
        "Sample: T-X | Measurement: Glucose | Reading: 10.5 | Dilution: 1 | Unit: g/L",
      ]);

      const res = await extractFromUpload({
        experiment: EXPERIMENT,
        filename: "synthetic-report.pdf",
        mime: "application/pdf",
        bytes: pdfBytes,
        samples: SAMPLES,
        measurements: MEASUREMENTS,
      });

      expect(res.model).toBe(process.env.GEMINI_MODEL || "gemini-3.5-flash-lite");
      expect(res.payload.kind).toBe("ai_extracted");
      expect(res.payload.items.length).toBeGreaterThanOrEqual(2);

      const item41 = res.payload.items.find(
        (i) => i.extractedSampleLabel === "4.1"
      );
      expect(item41).toBeDefined();
      expect(item41?.proposedSampleId).toBe(SAMPLES[0].id);
      expect(item41?.rawValue).toBeCloseTo(0.62);

      const itemTx = res.payload.items.find(
        (i) => i.extractedSampleLabel === "T-X"
      );
      expect(itemTx).toBeDefined();
      expect(itemTx?.proposedSampleId).toBeNull();
      expect(itemTx?.decision).toBe("skip");
    },
    45000
  );

  it.skipIf(!liveReady)(
    "generateAiSummary produces verified evidence links from live Gemini",
    async () => {
      const uploads: UploadRow[] = [
        {
          id: "66666666-6666-4666-8666-666666666661",
          experiment_id: EXPERIMENT.id,
          path: "experiments/e999/up1/synthetic-report.pdf",
          filename: "synthetic-report.pdf",
          mime: "application/pdf",
          sha256: "deadbeef",
          size_bytes: 512,
          uploader_id: PROFILES[0].id,
          state: "confirmed",
          error: null,
          created_at: "2026-12-01T05:00:00Z",
        },
      ];

      const results: ResultRow[] = [
        {
          id: "77777777-7777-4777-8777-777777777771",
          sample_id: SAMPLES[0].id,
          measurement_id: MEASUREMENTS[0].id,
          raw_value: 0.62,
          dilution: 2,
          value: 1.24,
          value_text: null,
          unit: "AU",
          upload_id: uploads[0].id,
          is_primary: true,
          flagged: false,
          extra: {},
          created_by: PROFILES[0].id,
          created_at: "2026-12-01T06:00:00Z",
        },
      ];

      const expectations: ExpectationRow[] = [
        {
          id: "88888888-8888-4888-8888-888888888881",
          experiment_id: EXPERIMENT.id,
          sample_id: null,
          measurement_id: MEASUREMENTS[0].id,
          needed: true,
          contact_id: null,
        },
      ];

      const overview = await generateAiSummary({
        experiment: EXPERIMENT,
        samples: SAMPLES,
        measurements: MEASUREMENTS,
        results,
        expectations,
        uploads,
        profiles: PROFILES,
        now: new Date("2026-12-03T00:00:00Z"),
      });

      expect(overview.payload.executive_summary.length).toBeGreaterThan(10);
      expect(overview.payload.statements.length).toBeGreaterThanOrEqual(1);

      const allowedIds = new Set([
        results[0].id,
        uploads[0].id,
        SAMPLES[0].id,
        SAMPLES[1].id,
      ]);
      for (const stmt of overview.payload.statements) {
        for (const cid of stmt.cited_ids) {
          expect(allowedIds.has(cid)).toBe(true);
        }
      }
      expect(
        overview.payload.statements.some((s) => s.evidence.length > 0)
      ).toBe(true);
    },
    45000
  );
});
