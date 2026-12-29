import { describe, expect, it } from "vitest";
import type { AiProvider } from "@/lib/ai/client";
import { buildExperimentEvidencePackage } from "@/lib/ai/context";
import { extractFromUpload } from "@/lib/ai/extract";
import { extractionOutputSchema } from "@/lib/ai/schemas";
import { generateAiSummary, stripUuidsFromText } from "@/lib/ai/summary";
import type {
  Experiment,
  ExpectationRow,
  Measurement,
  Profile,
  ResultRow,
  Sample,
  UploadRow,
} from "@/lib/db/types";
import { parseUploadToSuggestionPayload } from "@/lib/parsers";

const EXPERIMENT: Experiment = {
  id: "exp-1",
  project_id: "proj-1",
  code: "E001",
  name: "Demo Shake Flask Run",
  owner_id: "u-1",
  human_summary: "Initial human protocol note",
  created_at: "2026-12-01T00:00:00Z",
};

const PROFILES: Profile[] = [{ id: "u-1", name: "Maya Admin", role: "admin" }];

const SAMPLES: Sample[] = [
  {
    id: "s-41",
    experiment_id: "exp-1",
    label: "4.1",
    vessel: "F1",
    sampled_at: "2026-12-01T04:30:00Z",
    extra: {},
  },
  {
    id: "s-410",
    experiment_id: "exp-1",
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
    contact_id: "u-1",
    due_hours: 24,
  },
];

const RESULTS: ResultRow[] = [
  {
    id: "res-1",
    sample_id: "s-41",
    measurement_id: "m-od",
    raw_value: 0.45,
    dilution: 2,
    value: 0.9,
    value_text: null,
    unit: "AU",
    upload_id: "up-1",
    is_primary: true,
    flagged: false,
    extra: {},
    created_by: "u-1",
    created_at: "2026-12-01T06:00:00Z",
  },
];

const UPLOADS: UploadRow[] = [
  {
    id: "up-1",
    experiment_id: "exp-1",
    path: "experiments/exp-1/up-1/report.pdf",
    filename: "report.pdf",
    mime: "application/pdf",
    sha256: "abc123",
    size_bytes: 1024,
    uploader_id: "u-1",
    state: "needs_review",
    error: null,
    created_at: "2026-12-01T05:30:00Z",
  },
];

const EXPECTATIONS: ExpectationRow[] = [
  {
    id: "ex-1",
    experiment_id: "exp-1",
    sample_id: null,
    measurement_id: "m-od",
    needed: true,
    contact_id: null,
  },
];

describe("Phase 5 AI extraction, offline fallback, and overview evidence verification", () => {
  it("extractFromUpload never guesses non-exact aliases and validates with zod", async () => {
    const mockProvider: AiProvider = {
      modelName: "gemini-3.5-flash-lite",
      isEnabled: () => true,
      async extractDocument() {
        return {
          document_summary: "External lab report for two samples.",
          items: [
            {
              sample_label: "4.1",
              matched: true,
              sampled_at: null,
              measurement: "OD",
              raw_value: 0.45,
              dilution: 2,
              unit: "AU",
              source_location: "Page 1, Table 1, Row 1",
              evidence: "4.1 | OD | 0.45 (2x)",
              confidence: 0.96,
              note: null,
            },
            {
              sample_label: "T-A",
              matched: true, // model claims matched, but server must reject non-exact match!
              sampled_at: null,
              measurement: "OD600",
              raw_value: -0.2,
              dilution: 1,
              unit: "AU",
              source_location: "Page 1, Table 1, Row 2",
              evidence: "T-A | OD600 | -0.2",
              confidence: 0.9,
              note: "Check negative reading",
            },
          ],
          unresolved_questions: ["Does T-A map to sample 4.10?"],
        };
      },
      async generateOverview() {
        throw new Error("not used");
      },
    };

    const res = await extractFromUpload({
      experiment: EXPERIMENT,
      filename: "report.pdf",
      mime: "application/pdf",
      bytes: new Uint8Array([1, 2, 3]),
      samples: SAMPLES,
      measurements: MEASUREMENTS,
      provider: mockProvider,
    });

    expect(res.payload.kind).toBe("ai_extracted");
    expect(res.payload.items).toHaveLength(2);
    expect(res.payload.items[0].proposedSampleId).toBe("s-41");
    expect(res.payload.items[0].decision).toBe("confirm");

    // Non-exact "T-A" must remain unresolved and skipped until human maps it
    expect(res.payload.items[1].matched).toBe(false);
    expect(res.payload.items[1].proposedSampleId).toBeNull();
    expect(res.payload.items[1].decision).toBe("skip");
    expect(res.payload.items[1].warnings.some((w) => w.includes("Negative"))).toBe(true);

    // Malformed output rejected by zod
    expect(() =>
      extractionOutputSchema.parse({ items: [{ confidence: 5 }] })
    ).toThrow();
  });

  it("keeps PDF/image uploads working via manual fallback when AI_ENABLED=false or provider errors", async () => {
    const disabledProvider: AiProvider = {
      modelName: "gemini-3.5-flash-lite",
      isEnabled: () => false,
      async extractDocument() {
        throw new Error("should not be called");
      },
      async generateOverview() {
        throw new Error("should not be called");
      },
    };

    const offRes = await parseUploadToSuggestionPayload({
      filename: "plate.png",
      mime: "image/png",
      bytes: new Uint8Array([137, 80, 78, 71]),
      samples: SAMPLES,
      measurements: MEASUREMENTS,
      aiProvider: disabledProvider,
    });
    expect(offRes.parseError).toBeNull();
    expect(offRes.payload.kind).toBe("manual_only");
    expect(offRes.payload.note).toContain("AI_ENABLED=false");

    const failingProvider: AiProvider = {
      modelName: "gemini-3.5-flash-lite",
      isEnabled: () => true,
      async extractDocument() {
        throw new Error("Gemini API error (429): quota exceeded");
      },
      async generateOverview() {
        throw new Error("not used");
      },
    };

    const errRes = await parseUploadToSuggestionPayload({
      filename: "report.pdf",
      mime: "application/pdf",
      bytes: new Uint8Array([37, 80, 68, 70]),
      samples: SAMPLES,
      measurements: MEASUREMENTS,
      aiProvider: failingProvider,
    });
    expect(errRes.parseError).toContain("429");
    expect(errRes.payload.kind).toBe("manual_only");
  });

  it("generateAiSummary drops unknown IDs and builds verified links without leaking emails", async () => {
    const evidencePkg = buildExperimentEvidencePackage({
      experiment: EXPERIMENT,
      samples: SAMPLES,
      measurements: MEASUREMENTS,
      results: RESULTS,
      expectations: EXPECTATIONS,
      uploads: UPLOADS,
      profiles: PROFILES,
      now: new Date("2026-12-03T00:00:00Z"),
    });

    const serialized = JSON.stringify(evidencePkg);
    expect(serialized).not.toContain("@");
    expect(evidencePkg.gaps.some((g) => g.status === "missing")).toBe(true);
    expect(evidencePkg.text_context.some((line) => line.includes("Sample 4.1"))).toBe(true);
    expect(JSON.stringify(evidencePkg.text_context)).not.toContain("s-41");
    expect(JSON.stringify(evidencePkg.gaps)).not.toContain("s-410");

    const strayUuid = "123e4567-e89b-12d3-a456-426614174000";
    expect(
      stripUuidsFromText(`Sample 4.1 (${strayUuid}) recorded OD600 = 0.9 AU.`)
    ).toBe("Sample 4.1 recorded OD600 = 0.9 AU.");

    const mockOverviewProvider: AiProvider = {
      modelName: "gemini-3.5-flash-lite",
      isEnabled: () => true,
      async extractDocument() {
        throw new Error("not used");
      },
      async generateOverview() {
        return {
          executive_summary:
            `Sample 4.1 (${strayUuid}) has confirmed OD600 = 0.9 AU; sample 4.10 is missing OD600.`,
          statements: [
            {
              text: `Confirmed OD600 reading of 0.9 AU for sample 4.1 (${strayUuid}) from report.pdf.`,
              category: "observation",
              cited_ids: ["res-1", "up-1", "hallucinated-id-999"],
              limitations: [`Check record ${strayUuid}`],
            },
            {
              text: "Possible media shift observed.",
              category: "observation",
              cited_ids: ["non-existent-id"],
              limitations: [],
            },
          ],
        };
      },
    };

    const overview = await generateAiSummary({
      experiment: EXPERIMENT,
      samples: SAMPLES,
      measurements: MEASUREMENTS,
      results: RESULTS,
      expectations: EXPECTATIONS,
      uploads: UPLOADS,
      profiles: PROFILES,
      provider: mockOverviewProvider,
      now: new Date("2026-12-03T00:00:00Z"),
    });

    // Unknown ID dropped; valid result & upload IDs converted to verified links; UUIDs stripped from prose
    const first = overview.payload.statements[0];
    expect(overview.payload.executive_summary).not.toContain(strayUuid);
    expect(first.text).not.toContain(strayUuid);
    expect(first.limitations[0]).not.toContain(strayUuid);
    expect(first.cited_ids).toEqual(["res-1", "up-1"]);
    expect(first.evidence.map((e) => e.href)).toEqual([
      "#cell-s-41-m-od",
      "/review/up-1",
    ]);

    // Statement with only unknown IDs is marked interpretation with limitation
    const second = overview.payload.statements[1];
    expect(second.cited_ids).toEqual([]);
    expect(second.category).toBe("interpretation");
    expect(second.limitations).toContain("No verified record link attached");
  });
});
