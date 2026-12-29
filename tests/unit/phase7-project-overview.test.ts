import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { AiProvider } from "@/lib/ai/client";
import { generateProjectAiSummary } from "@/lib/ai/project-summary";
import type {
  Experiment,
  ExpectationRow,
  Measurement,
  Profile,
  Project,
  ResultRow,
  Sample,
  SummaryRow,
  UploadRow,
} from "@/lib/db/types";

const PROJECT: Project = {
  id: "proj-1",
  name: "Demo Fermentation Project",
  description: "Cross-experiment project test.",
  created_by: "u-1",
  created_at: "2026-12-01T00:00:00Z",
};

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

const UPLOADS: UploadRow[] = [
  {
    id: "up-1",
    experiment_id: "exp-1",
    path: "proj-1/exp-1/run1.csv",
    filename: "run1.csv",
    mime: "text/csv",
    sha256: "abc",
    size_bytes: 120,
    uploader_id: "u-1",
    state: "confirmed",
    error: null,
    created_at: "2026-12-01T05:00:00Z",
  },
];

const LATEST_SUMMARIES: Record<string, SummaryRow> = {
  "exp-1": {
    id: "sum-1",
    experiment_id: "exp-1",
    model: "gemini-2.5-flash",
    stale: false,
    created_at: "2026-12-01T07:00:00Z",
    sentences: {
      executive_summary: "E001 shows elevated OD600 in sample 4.1.",
      prompt_version: "v1",
      counts: {
        samples: 1,
        confirmed_results: 1,
        uploads: 1,
        missing_gaps: 0,
        flagged_results: 1,
      },
      statements: [
        {
          text: "Sample 4.1 reached 0.9 AU.",
          category: "observation",
          cited_ids: ["res-1"],
          evidence: [
            {
              id: "res-1",
              kind: "result",
              label: "4.1 · OD600",
              href: "/experiments/exp-1?view=data#cell-s-1-m-od",
            },
          ],
          limitations: [],
        },
      ],
    },
  },
};

function makeMockProvider(enabled = true): AiProvider {
  return {
    modelName: "gemini-mock",
    isEnabled: () => enabled,
    async extractDocument() {
      throw new Error("not used");
    },
    async generateOverview({ contextJson }) {
      expect(contextJson).toContain("Demo Fermentation Project");
      expect(contextJson).toContain("E001");
      expect(contextJson).toContain("E002");
      return {
        executive_summary:
          "Project summary across 550e8400-e29b-41d4-a716-446655440000 runs shows 1 flagged result and 1 missing Glucose measurement.",
        statements: [
          {
            text: "E001 has a flagged OD600 value (11111111-1111-4111-8111-111111111111) from run1.csv.",
            category: "warning",
            cited_ids: [
              "exp-1",
              "res-1",
              "up-1",
              "hallucinated-id-from-other-project",
            ],
            limitations: ["Check raw ref 22222222-2222-4222-8222-222222222222"],
          },
          {
            text: "Unlinked claim across experiments.",
            category: "observation",
            cited_ids: ["non-existent-id"],
            limitations: [],
          },
        ],
      };
    },
  };
}

describe("phase7 project AI overview", () => {
  it("verifies cited IDs, builds cross-experiment links, strips UUIDs, and computes real counts", async () => {
    const out = await generateProjectAiSummary({
      project: PROJECT,
      experiments: EXPERIMENTS,
      samples: SAMPLES,
      measurements: MEASUREMENTS,
      results: RESULTS,
      expectations: EXPECTATIONS,
      uploads: UPLOADS,
      latestSummaryByExperiment: LATEST_SUMMARIES,
      profiles: PROFILES,
      provider: makeMockProvider(true),
      now: new Date("2026-12-03T12:00:00Z"),
    });

    expect(out.model).toBe("gemini-mock");
    expect(out.payload.counts).toEqual({
      experiments: 2,
      samples: 2,
      confirmed_results: 1,
      uploads: 1,
      missing_gaps: 1,
      flagged_results: 1,
    });

    expect(out.payload.executive_summary).not.toMatch(
      /[0-9a-f]{8}-[0-9a-f]{4}-/i
    );

    const first = out.payload.statements[0];
    expect(first.cited_ids).toEqual(["exp-1", "res-1", "up-1"]);
    expect(first.evidence.map((e) => e.href)).toEqual([
      "/experiments/exp-1",
      "/experiments/exp-1?view=data#cell-s-1-m-od",
      "/review/up-1",
    ]);
    expect(first.text).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/i);
    expect(first.limitations[0]).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/i);

    // Statement with zero valid citations downgrades from observation to interpretation
    const second = out.payload.statements[1];
    expect(second.category).toBe("interpretation");
    expect(second.evidence).toEqual([]);
    expect(second.limitations).toContain("No verified record link attached");
  });

  it("rejects project AI generation cleanly when AI_ENABLED=false", async () => {
    await expect(
      generateProjectAiSummary({
        project: PROJECT,
        experiments: EXPERIMENTS,
        samples: SAMPLES,
        measurements: MEASUREMENTS,
        results: RESULTS,
        expectations: EXPECTATIONS,
        uploads: UPLOADS,
        latestSummaryByExperiment: LATEST_SUMMARIES,
        profiles: PROFILES,
        provider: makeMockProvider(false),
      })
    ).rejects.toThrow("AI overview is disabled (AI_ENABLED=false).");
  });

  it("keeps ProjectAiOverview theme-aware and strictly on-demand without useEffect auto-generation", () => {
    const componentPath = path.resolve(
      process.cwd(),
      "components/projects/project-ai-overview.tsx"
    );
    const pagePath = path.resolve(process.cwd(), "app/projects/[id]/page.tsx");
    const componentSrc = readFileSync(componentPath, "utf8");
    const pageSrc = readFileSync(pagePath, "utf8");

    expect(componentSrc).toContain("AI project overview");
    expect(componentSrc).toContain("AI draft");
    expect(componentSrc).toContain("Outdated");
    expect(componentSrc).toContain("Generate AI overview");
    expect(componentSrc).toContain("No AI project overview yet");
    expect(componentSrc).toContain("stripUuidsFromText");
    expect(componentSrc).not.toContain("useEffect");
    expect(componentSrc).not.toMatch(
      /bg-(emerald|amber|red|orange|slate|blue|white)-50\b/
    );

    expect(pageSrc).toContain("ProjectAiOverview");
    expect(pageSrc).toContain("latestSummaryByExperiment");
    expect(pageSrc).toContain("aiEnabled");
  });
});
