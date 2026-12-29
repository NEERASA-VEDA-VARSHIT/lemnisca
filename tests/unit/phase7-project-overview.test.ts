import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildProjectExperimentOverviews } from "@/lib/ai/facts";
import { OVERVIEW_PROMPT_VERSION } from "@/lib/ai/prompts/summary";
import type {
  Experiment,
  ExpectationRow,
  Measurement,
  Profile,
  ResultRow,
  Sample,
  SummaryRow,
  UploadRow,
} from "@/lib/db/types";

const PROFILES: Profile[] = [
  { id: "u-1", name: "Maya Admin", role: "admin" },
  { id: "u-2", name: "Arjun Member", role: "member" },
];

const EXPERIMENTS: Experiment[] = [
  {
    id: "exp-1",
    project_id: "proj-1",
    code: "E001",
    name: "Shake Flask Baseline",
    owner_id: "u-1",
    human_summary: "Baseline strain screen.",
    created_at: "2026-12-01T00:00:00Z",
  },
  {
    id: "exp-2",
    project_id: "proj-1",
    code: "E002",
    name: "Bioreactor Scale-Up",
    owner_id: "u-2",
    human_summary: null,
    created_at: "2026-12-02T00:00:00Z",
  },
  {
    id: "exp-3",
    project_id: "proj-1",
    code: "E003",
    name: "No Draft Yet Run",
    owner_id: "u-2",
    human_summary: null,
    created_at: "2026-12-03T00:00:00Z",
  },
];

const SAMPLES: Sample[] = [
  {
    id: "s-1",
    experiment_id: "exp-1",
    label: "4.1",
    vessel: "F1",
    sampled_at: "2026-12-01T04:00:00Z",
    extra: {},
  },
  {
    id: "s-2",
    experiment_id: "exp-2",
    label: "B10",
    vessel: "BR1",
    sampled_at: "2026-12-02T04:00:00Z",
    extra: {},
  },
  {
    id: "s-3a",
    experiment_id: "exp-3",
    label: "C1",
    vessel: "F3",
    sampled_at: "2026-12-03T00:00:00Z",
    extra: {},
  },
  {
    id: "s-3b",
    experiment_id: "exp-3",
    label: "C2",
    vessel: "F3",
    sampled_at: "2026-12-03T04:00:00Z",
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
  {
    id: "m-glc",
    name: "Glucose",
    unit: "g/L",
    aliases: [],
    contact_id: "u-2",
    due_hours: 12,
  },
];

const RESULTS: ResultRow[] = [
  {
    id: "res-1",
    sample_id: "s-1",
    measurement_id: "m-od",
    raw_value: 0.45,
    dilution: 2,
    value: 0.9,
    value_text: null,
    unit: "AU",
    upload_id: "up-1",
    is_primary: true,
    flagged: true,
    extra: {},
    created_by: "u-1",
    created_at: "2026-12-01T06:00:00Z",
  },
  {
    id: "res-3a",
    sample_id: "s-3a",
    measurement_id: "m-od",
    raw_value: 0.5,
    dilution: 1,
    value: 0.5,
    value_text: null,
    unit: "AU",
    upload_id: null,
    is_primary: true,
    flagged: false,
    extra: {},
    created_by: "u-2",
    created_at: "2026-12-03T01:00:00Z",
  },
  {
    id: "res-3b",
    sample_id: "s-3b",
    measurement_id: "m-od",
    raw_value: 1.5,
    dilution: 1,
    value: 1.5,
    value_text: null,
    unit: "AU",
    upload_id: null,
    is_primary: true,
    flagged: false,
    extra: {},
    created_by: "u-2",
    created_at: "2026-12-03T05:00:00Z",
  },
];

const EXPECTATIONS: ExpectationRow[] = [
  {
    id: "ex-1",
    experiment_id: "exp-1",
    sample_id: null,
    measurement_id: "m-od",
    needed: true,
    contact_id: "u-1",
  },
  {
    id: "ex-2",
    experiment_id: "exp-2",
    sample_id: null,
    measurement_id: "m-glc",
    needed: true,
    contact_id: "u-2",
  },
];

const UPLOADS: UploadRow[] = [];

const LATEST_SUMMARIES: Record<string, SummaryRow> = {
  "exp-1": {
    id: "sum-1",
    experiment_id: "exp-1",
    model: "gemini-3.5-flash-lite",
    stale: false,
    created_at: "2026-12-01T07:00:00Z",
    sentences: {
      headline: "E001 OD600 in sample 4.1 is flagged (550e8400-e29b-41d4-a716-446655440000).",
      executive_summary: "E001 shows elevated OD600 in sample 4.1.",
      prompt_version: OVERVIEW_PROMPT_VERSION,
      counts: {
        samples: 1,
        confirmed_results: 1,
        uploads: 0,
        missing_gaps: 0,
        flagged_results: 1,
      },
      statements: [],
    },
  },
  "exp-2": {
    id: "sum-2",
    experiment_id: "exp-2",
    model: "gemini-2.5-flash",
    stale: false,
    created_at: "2026-12-02T07:00:00Z",
    sentences: {
      executive_summary: "Legacy prompt summary for E002.",
      prompt_version: "overview-v2",
      counts: {
        samples: 1,
        confirmed_results: 0,
        uploads: 0,
        missing_gaps: 1,
        flagged_results: 0,
      },
      statements: [],
    },
  },
};

describe("phase7 project overview (pure code, zero extra AI call)", () => {
  it("builds one line per experiment with headline, gap count, and outdated state including old prompt version", () => {
    const rows = buildProjectExperimentOverviews({
      experiments: EXPERIMENTS,
      samples: SAMPLES,
      measurements: MEASUREMENTS,
      results: RESULTS,
      expectations: EXPECTATIONS,
      uploads: UPLOADS,
      latestSummaryByExperiment: LATEST_SUMMARIES,
      profiles: PROFILES,
      now: new Date("2026-12-04T00:00:00Z"),
    });

    expect(rows).toHaveLength(3);

    // E001: current prompt version, 0 gaps, 1 flagged, UUID stripped from headline
    expect(rows[0]).toMatchObject({
      experimentId: "exp-1",
      code: "E001",
      gapCount: 0,
      flaggedCount: 1,
      outdated: false,
      hasSavedSummary: true,
    });
    expect(rows[0].headline).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/i);

    // E002: overview-v2 must be marked outdated even if DB stale=false; 1 missing gap
    expect(rows[1]).toMatchObject({
      experimentId: "exp-2",
      code: "E002",
      gapCount: 1,
      outdated: true,
      hasSavedSummary: true,
      headline: "Legacy prompt summary for E002.",
    });

    // E003: no saved AI summary -> pure computed-fact headline, zero AI calls
    expect(rows[2]).toMatchObject({
      experimentId: "exp-3",
      code: "E003",
      gapCount: 0,
      outdated: false,
      hasSavedSummary: false,
    });
    expect(rows[2].headline).toContain("F3 OD600");
    expect(rows[2].headline).toContain("+1 AU over 4 h");
  });

  it("keeps ProjectAiOverview free of AI calls, useEffect, and hardcoded light-only backgrounds", () => {
    const componentPath = path.resolve(
      process.cwd(),
      "components/projects/project-ai-overview.tsx"
    );
    const pagePath = path.resolve(process.cwd(), "app/projects/[id]/page.tsx");
    const componentSrc = readFileSync(componentPath, "utf8");
    const pageSrc = readFileSync(pagePath, "utf8");

    expect(componentSrc).toContain("AI project overview");
    expect(componentSrc).toContain("Outdated");
    expect(componentSrc).toContain("View evidence");
    expect(componentSrc).toContain("stripUuidsFromText");
    expect(componentSrc).not.toContain("generateProjectSummary");
    expect(componentSrc).not.toContain("useEffect");
    expect(componentSrc).not.toMatch(
      /bg-(emerald|amber|red|orange|slate|blue|white)-50\b/
    );

    expect(pageSrc).toContain("ProjectAiOverview");
    expect(pageSrc).toContain("projectOverviews");
  });
});
