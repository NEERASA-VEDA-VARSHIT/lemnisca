import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { AiProvider } from "@/lib/ai/client";
import {
  buildFallbackOverviewFromFacts,
  computeExperimentFacts,
  countOverviewWords,
} from "@/lib/ai/facts";
import {
  isSummaryOutdated,
  OVERVIEW_PROMPT_VERSION,
} from "@/lib/ai/prompts/summary";
import {
  generateAiSummary,
  resolveExperimentOverview,
} from "@/lib/ai/summary";
import type {
  Experiment,
  ExpectationRow,
  Measurement,
  Profile,
  ResultRow,
  Sample,
  UploadRow,
} from "@/lib/db/types";

const EXPERIMENT: Experiment = {
  id: "exp-1",
  project_id: "proj-1",
  code: "E101",
  name: "Synthetic Fed-Batch Overview Test",
  owner_id: "u-1",
  human_summary: null,
  created_at: "2026-12-01T00:00:00Z",
};

const PROFILES: Profile[] = [
  { id: "u-1", name: "Maya Admin", role: "admin" },
  { id: "u-2", name: "Arjun Member", role: "member" },
];

const MEASUREMENTS: Measurement[] = [
  {
    id: "m-od",
    name: "OD600",
    unit: "AU",
    aliases: [],
    contact_id: "u-1",
    due_hours: 12,
  },
  {
    id: "m-glc",
    name: "Glucose",
    unit: "g/L",
    aliases: [],
    contact_id: "u-2",
    due_hours: 12,
  },
];

const SAMPLES: Sample[] = [
  {
    id: "s-a1",
    experiment_id: "exp-1",
    label: "4.1",
    vessel: "Flask-A",
    sampled_at: "2026-12-01T04:00:00Z",
    extra: {},
  },
  {
    id: "s-a2",
    experiment_id: "exp-1",
    label: "4.2",
    vessel: "Flask-A",
    sampled_at: "2026-12-01T08:00:00Z", // flagged outlier at intermediate time
    extra: {},
  },
  {
    id: "s-a3",
    experiment_id: "exp-1",
    label: "4.10",
    vessel: "Flask-A",
    sampled_at: "2026-12-01T12:00:00Z",
    extra: {},
  },
  {
    id: "s-b1",
    experiment_id: "exp-1",
    label: "B1",
    vessel: "Flask-B",
    sampled_at: "2026-12-01T04:00:00Z", // same sampling time as s-a1
    extra: {},
  },
  {
    id: "s-b3",
    experiment_id: "exp-1",
    label: "B10",
    vessel: "Flask-B",
    sampled_at: "2026-12-01T12:00:00Z", // same time as s-a3, but Glucose unit differs!
    extra: {},
  },
  {
    id: "s-unk",
    experiment_id: "exp-1",
    label: "T_unk",
    vessel: "Flask-A",
    sampled_at: null, // unknown sampling time -> excluded from trends and comparisons
    extra: {},
  },
];

const UPLOADS: UploadRow[] = [
  {
    id: "up-1",
    experiment_id: "exp-1",
    path: "experiments/exp-1/up-1/plate.csv",
    filename: "plate.csv",
    mime: "text/csv",
    sha256: "abc",
    size_bytes: 256,
    uploader_id: "u-1",
    state: "needs_review",
    error: null,
    created_at: "2026-12-01T05:00:00Z",
  },
];

const RESULTS: ResultRow[] = [
  // Flask-A OD600: 0.40 -> (flagged 9.99 excluded!) -> 1.85 (+1.45 AU over 8 h)
  {
    id: "res-a1-od",
    sample_id: "s-a1",
    measurement_id: "m-od",
    raw_value: 0.4,
    dilution: 1,
    value: 0.4,
    value_text: null,
    unit: "AU",
    upload_id: "up-1",
    is_primary: true,
    flagged: false,
    extra: {},
    created_by: "u-1",
    created_at: "2026-12-01T05:00:00Z",
  },
  {
    id: "res-a2-od-flag",
    sample_id: "s-a2",
    measurement_id: "m-od",
    raw_value: 9.99,
    dilution: 1,
    value: 9.99,
    value_text: null,
    unit: "AU",
    upload_id: "up-1",
    is_primary: true,
    flagged: true, // MUST be excluded from Flask-A OD600 trend!
    extra: {},
    created_by: "u-1",
    created_at: "2026-12-01T09:00:00Z",
  },
  {
    id: "res-a3-od",
    sample_id: "s-a3",
    measurement_id: "m-od",
    raw_value: 1.85,
    dilution: 1,
    value: 1.85,
    value_text: null,
    unit: "AU",
    upload_id: null,
    is_primary: true,
    flagged: false,
    extra: {},
    created_by: "u-1",
    created_at: "2026-12-01T13:00:00Z",
  },
  // Flask-B OD600 at 04:00 (same sampling time & unit as s-a1 -> comparable!)
  {
    id: "res-b1-od",
    sample_id: "s-b1",
    measurement_id: "m-od",
    raw_value: 0.9,
    dilution: 1,
    value: 0.9,
    value_text: null,
    unit: "AU",
    upload_id: null,
    is_primary: true,
    flagged: false,
    extra: {},
    created_by: "u-2",
    created_at: "2026-12-01T05:30:00Z",
  },
  // Flask-A Glucose at 12:00 (g/L) vs Flask-B Glucose at 12:00 (mmol/L) -> DIFFERENT UNITS, NEVER compare!
  {
    id: "res-a3-glc",
    sample_id: "s-a3",
    measurement_id: "m-glc",
    raw_value: 5.0,
    dilution: 1,
    value: 5.0,
    value_text: null,
    unit: "g/L",
    upload_id: null,
    is_primary: true,
    flagged: false,
    extra: {},
    created_by: "u-1",
    created_at: "2026-12-01T13:00:00Z",
  },
  {
    id: "res-b3-glc",
    sample_id: "s-b3",
    measurement_id: "m-glc",
    raw_value: 28.0,
    dilution: 1,
    value: 28.0,
    value_text: null,
    unit: "mmol/L",
    upload_id: null,
    is_primary: true,
    flagged: false,
    extra: {},
    created_by: "u-2",
    created_at: "2026-12-01T13:00:00Z",
  },
  // Unknown sampling time result -> NEVER included in trend or cross-vessel comparison!
  {
    id: "res-unk-od",
    sample_id: "s-unk",
    measurement_id: "m-od",
    raw_value: 7.77,
    dilution: 1,
    value: 7.77,
    value_text: null,
    unit: "AU",
    upload_id: null,
    is_primary: true,
    flagged: false,
    extra: {},
    created_by: "u-1",
    created_at: "2026-12-01T14:00:00Z",
  },
];

const EXPECTATIONS: ExpectationRow[] = [
  {
    id: "ex-od",
    experiment_id: "exp-1",
    sample_id: null,
    measurement_id: "m-od",
    needed: true,
    contact_id: "u-1",
  },
];

describe("Phase 7 concise grounded AI overview", () => {
  it("computes vessel trends excluding flagged/unknown-time values and guards units + times", () => {
    const facts = computeExperimentFacts({
      experiment: EXPERIMENT,
      samples: SAMPLES,
      measurements: MEASUREMENTS,
      results: RESULTS,
      expectations: EXPECTATIONS,
      uploads: UPLOADS,
      profiles: PROFILES,
      now: new Date("2026-12-03T00:00:00Z"),
    });

    expect(facts.hasEnoughDataForTrend).toBe(true);
    expect(facts.trends).toHaveLength(1);
    expect(facts.trends[0]).toMatchObject({
      vessel: "Flask-A",
      measurementName: "OD600",
      unit: "AU",
      firstSampleLabel: "4.1",
      firstValue: 0.4,
      latestSampleLabel: "4.10",
      latestValue: 1.85,
      change: 1.45,
      spanHours: 8,
      excludedFlaggedCount: 1,
      excludedUnknownTimeCount: 1,
    });

    // Trend fact explicitly mentions excluded flagged value
    const trendFact = facts.facts.find((f) => f.kind === "vessel_trend");
    expect(trendFact?.text).toContain("1 flagged value excluded");

    // Only OD600 at 04:00 (Flask-A vs Flask-B, same unit AU) is compared; Glucose (g/L vs mmol/L) is NOT compared!
    expect(facts.comparisons).toHaveLength(1);
    expect(facts.comparisons[0]).toMatchObject({
      measurementName: "OD600",
      unit: "AU",
      minVessel: "Flask-A",
      minValue: 0.4,
      maxVessel: "Flask-B",
      maxValue: 0.9,
      difference: 0.5,
    });

    // Unit mismatch & unknown time caveats emitted
    expect(facts.facts.some((f) => f.kind === "unit_mismatch")).toBe(true);
    expect(facts.facts.some((f) => f.kind === "unknown_time_note")).toBe(true);
    expect(facts.missingCells.some((m) => m.sampleLabel === "B10")).toBe(true);
    expect(facts.flaggedCells[0].numericValue).toBe(9.99);
  });

  it("rejects bullets with unknown fact IDs or numbers not present in cited facts and caps output at 80 words", async () => {
    const facts = computeExperimentFacts({
      experiment: EXPERIMENT,
      samples: SAMPLES,
      measurements: MEASUREMENTS,
      results: RESULTS,
      expectations: EXPECTATIONS,
      uploads: UPLOADS,
      profiles: PROFILES,
      now: new Date("2026-12-03T00:00:00Z"),
    });

    const trendFact = facts.facts.find((f) => f.kind === "vessel_trend")!;
    const compFact = facts.facts.find((f) => f.kind === "vessel_comparison")!;
    const flaggedFact = facts.facts.find((f) => f.kind === "flagged_cell")!;
    const uploadFact = facts.facts.find((f) => f.kind === "upload_pending")!;

    const fakeAi: AiProvider = {
      modelName: "fake-gemini",
      isEnabled: () => true,
      async extractDocument() {
        throw new Error("not used");
      },
      async generateOverview() {
        return {
          headline: "Flask-A OD600 increased by 1.45 AU over 8 h while flagged values were excluded.",
          what_changed: [
            {
              // Valid cited fact & valid numbers
              text: "Flask-A OD600 rose from 0.4 to 1.85 AU (+1.45 AU over 8 h; 1 flagged excluded).",
              fact_ids: [trendFact.factId],
            },
            {
              // WRONG NUMBER: 99.5 is NOT in compFact!
              text: "Flask-B OD600 was 99.5 AU compared with 0.4 AU in Flask-A.",
              fact_ids: [compFact.factId],
            },
            {
              // UNKNOWN FACT ID: F999 does not exist!
              text: "Flask-B Glucose rose by 0.5 AU.",
              fact_ids: ["F999"],
            },
          ],
          check_before_trusting: [
            {
              // Valid flagged fact + file upload fact
              text: "Sample 4.2 OD600 = 9.99 AU is flagged; plate.csv needs review.",
              fact_ids: [flaggedFact.factId, uploadFact.factId],
            },
            {
              // Wrong number 4.10 used as a value when 4.10 is NOT even in compFact!
              text: "Flask-A OD600 was 4.10 AU at start.",
              fact_ids: [compFact.factId],
            },
          ],
        };
      },
    };

    const res = await generateAiSummary({
      experiment: EXPERIMENT,
      samples: SAMPLES,
      measurements: MEASUREMENTS,
      results: RESULTS,
      expectations: EXPECTATIONS,
      uploads: UPLOADS,
      profiles: PROFILES,
      provider: fakeAi,
      now: new Date("2026-12-03T00:00:00Z"),
    });

    expect(res.payload.prompt_version).toBe(OVERVIEW_PROMPT_VERSION);
    expect(res.payload.rejected_bullets).toBe(3);

    expect(res.payload.what_changed).toHaveLength(1);
    expect(res.payload.what_changed![0].text).toContain("1.85 AU");
    expect(res.payload.what_changed![0].evidence.map((e) => e.href)).toEqual([
      "#cell-s-a1-m-od",
      "#cell-s-a3-m-od",
    ]);

    expect(res.payload.check_before_trusting).toHaveLength(1);
    expect(res.payload.check_before_trusting![0].evidence.map((e) => e.href)).toEqual([
      "#cell-s-a2-m-od",
      "/review/up-1",
    ]);

    const words = countOverviewWords(
      res.payload.headline!,
      res.payload.what_changed!,
      res.payload.check_before_trusting!
    );
    expect(words).toBeLessThanOrEqual(80);
  });

  it("handles insufficient data, AI off, and AI failure with plain computed-fact sentences under 80 words", async () => {
    const sparseResults = [RESULTS[0]]; // only 1 point -> no trend possible
    const sparseFacts = computeExperimentFacts({
      experiment: EXPERIMENT,
      samples: [SAMPLES[0], SAMPLES[2]],
      measurements: [MEASUREMENTS[0]],
      results: sparseResults,
      expectations: EXPECTATIONS,
      uploads: UPLOADS,
      profiles: PROFILES,
      now: new Date("2026-12-03T00:00:00Z"),
    });

    expect(sparseFacts.hasEnoughDataForTrend).toBe(false);
    const fallback = buildFallbackOverviewFromFacts(sparseFacts);
    expect(fallback.headline?.toLowerCase()).toContain("too little");
    expect(fallback.what_changed![0].text.toLowerCase()).toContain("too little");
    expect(fallback.word_count!).toBeLessThanOrEqual(80);

    // AI off
    const offRes = await resolveExperimentOverview({
      experiment: EXPERIMENT,
      samples: SAMPLES,
      measurements: MEASUREMENTS,
      results: RESULTS,
      expectations: EXPECTATIONS,
      uploads: UPLOADS,
      profiles: PROFILES,
      provider: {
        modelName: "gemini-mock",
        isEnabled: () => false,
        async extractDocument() {
          throw new Error("should not call");
        },
        async generateOverview() {
          throw new Error("should not call");
        },
      },
      now: new Date("2026-12-03T00:00:00Z"),
    });
    expect(offRes.mode).toBe("ai_off");
    expect(offRes.payload.source).toBe("facts_fallback");
    expect(offRes.payload.what_changed!.length).toBeGreaterThanOrEqual(1);

    // AI error -> falls back cleanly to plain computed sentences
    const errRes = await resolveExperimentOverview({
      experiment: EXPERIMENT,
      samples: SAMPLES,
      measurements: MEASUREMENTS,
      results: RESULTS,
      expectations: EXPECTATIONS,
      uploads: UPLOADS,
      profiles: PROFILES,
      provider: {
        modelName: "gemini-mock",
        isEnabled: () => true,
        async extractDocument() {
          throw new Error("not used");
        },
        async generateOverview() {
          throw new Error("Gemini API 503");
        },
      },
      now: new Date("2026-12-03T00:00:00Z"),
    });
    expect(errRes.mode).toBe("ai_failed_fallback");
    expect(errRes.payload.source).toBe("facts_fallback");
    expect(errRes.payload.headline).toContain("Flask-A OD600");
  });

  it("marks overviews from older prompt versions as outdated and links cleanly to Needs attention", () => {
    expect(
      isSummaryOutdated({
        stale: false,
        sentences: { prompt_version: "overview-v1" },
      })
    ).toBe(true);
    expect(
      isSummaryOutdated({
        stale: false,
        sentences: { prompt_version: "overview-v2" },
      })
    ).toBe(true);
    expect(
      isSummaryOutdated({
        stale: false,
        sentences: { prompt_version: OVERVIEW_PROMPT_VERSION },
      })
    ).toBe(false);
    expect(
      isSummaryOutdated({
        stale: true,
        sentences: { prompt_version: OVERVIEW_PROMPT_VERSION },
      })
    ).toBe(true);

    const overviewUi = readFileSync(
      path.resolve(process.cwd(), "components/sheet/experiment-overview.tsx"),
      "utf8"
    );
    expect(overviewUi).toContain('id="needs-attention"');
    expect(overviewUi).toContain('href="#needs-attention"');
    expect(overviewUi).toContain("What changed");
    expect(overviewUi).toContain("Check before trusting");
    expect(overviewUi).toContain("isSummaryOutdated");
  });
});
