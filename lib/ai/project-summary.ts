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
import { buildSheet } from "@/lib/domain/sheet";
import { stripUuidsFromText } from "@/lib/domain/text";
import { createGeminiProvider, type AiProvider } from "./client";
import type {
  StoredOverviewStatement,
  VerifiedEvidenceLink,
} from "./schemas";

export interface ProjectOverviewPayload {
  executive_summary: string;
  statements: StoredOverviewStatement[];
  counts: {
    experiments: number;
    samples: number;
    confirmed_results: number;
    uploads: number;
    missing_gaps: number;
    flagged_results: number;
  };
}

export async function generateProjectAiSummary(input: {
  project: Project;
  experiments: Experiment[];
  samples: Sample[];
  measurements: Measurement[];
  results: ResultRow[];
  expectations: ExpectationRow[];
  uploads: UploadRow[];
  latestSummaryByExperiment: Record<string, SummaryRow>;
  profiles: Profile[];
  provider?: AiProvider;
  now?: Date;
}): Promise<{ payload: ProjectOverviewPayload; model: string; generatedAt: string }> {
  const provider = input.provider ?? createGeminiProvider();
  if (!provider.isEnabled()) {
    throw new Error("AI overview is disabled (AI_ENABLED=false).");
  }

  const now = input.now ?? new Date();
  const profileMap = new Map(input.profiles.map((p) => [p.id, p.name]));
  const measMap = new Map(input.measurements.map((m) => [m.id, m]));
  const expMap = new Map(input.experiments.map((e) => [e.id, e]));
  const sampleMap = new Map(input.samples.map((s) => [s.id, s]));
  const uploadMap = new Map(input.uploads.map((u) => [u.id, u]));

  let totalMissingGaps = 0;
  let totalFlaggedResults = 0;
  let totalConfirmedResults = 0;

  const experimentSummaries = input.experiments.map((exp) => {
    const expSamples = input.samples.filter((s) => s.experiment_id === exp.id);
    const expSampleIds = new Set(expSamples.map((s) => s.id));
    const expResults = input.results.filter((r) => expSampleIds.has(r.sample_id));
    const expExpectations = input.expectations.filter(
      (ex) => ex.experiment_id === exp.id
    );
    const expUploads = input.uploads.filter((u) => u.experiment_id === exp.id);
    const sheet = buildSheet({
      experiment: exp,
      samples: expSamples,
      measurements: input.measurements,
      results: expResults,
      expectations: expExpectations,
      profiles: input.profiles,
      now,
    });

    const primaryResults = expResults.filter((r) => r.is_primary);
    totalConfirmedResults += primaryResults.length;
    totalMissingGaps += sheet.counts.missing;
    totalFlaggedResults += sheet.counts.flagged;

    const savedSummary = input.latestSummaryByExperiment[exp.id];

    return {
      id: exp.id,
      code: exp.code,
      name: exp.name,
      owner_name: exp.owner_id ? profileMap.get(exp.owner_id) ?? null : null,
      human_summary: exp.human_summary,
      sample_count: expSamples.length,
      confirmed_result_count: primaryResults.length,
      missing_gap_count: sheet.counts.missing,
      flagged_count: sheet.counts.flagged,
      upload_count: expUploads.length,
      existing_ai_summary: savedSummary
        ? stripUuidsFromText(savedSummary.sentences.executive_summary)
        : null,
    };
  });

  const flaggedOrNotableResults = input.results
    .filter((r) => r.is_primary)
    .slice(0, 40)
    .map((r) => {
      const sample = sampleMap.get(r.sample_id);
      const exp = sample ? expMap.get(sample.experiment_id) : undefined;
      const meas = measMap.get(r.measurement_id);
      return {
        id: r.id,
        experiment_code: exp?.code ?? "",
        sample_label: sample?.label ?? "Sample",
        measurement_name: meas?.name ?? "Measurement",
        value: r.value,
        value_text: r.value_text,
        unit: r.unit ?? meas?.unit ?? null,
        flagged: r.flagged,
      };
    });

  const contextPackage = {
    project: {
      name: input.project.name,
      description: input.project.description,
    },
    experiments: experimentSummaries,
    confirmed_results: flaggedOrNotableResults,
    uploads: input.uploads.map((u) => {
      const exp = expMap.get(u.experiment_id);
      return {
        id: u.id,
        experiment_code: exp?.code ?? "",
        filename: u.filename,
        state: u.state,
      };
    }),
  };

  const rawOverview = await provider.generateOverview({
    contextJson: JSON.stringify(contextPackage),
  });

  const resultMap = new Map(input.results.map((r) => [r.id, r]));

  const verifiedStatements: StoredOverviewStatement[] = rawOverview.statements.map(
    (stmt) => {
      const seenIds = new Set<string>();
      const validIds: string[] = [];
      const evidence: VerifiedEvidenceLink[] = [];

      for (const rawId of stmt.cited_ids) {
        if (seenIds.has(rawId)) continue;

        const exp = expMap.get(rawId);
        if (exp) {
          seenIds.add(rawId);
          validIds.push(rawId);
          evidence.push({
            id: rawId,
            kind: "sample",
            label: `${exp.code}: ${exp.name}`,
            href: `/experiments/${exp.id}`,
          });
          continue;
        }

        const upload = uploadMap.get(rawId);
        if (upload) {
          seenIds.add(rawId);
          validIds.push(rawId);
          evidence.push({
            id: rawId,
            kind: "upload",
            label: `File: ${upload.filename}`,
            href: `/review/${upload.id}`,
          });
          continue;
        }

        const res = resultMap.get(rawId);
        if (res) {
          const sample = sampleMap.get(res.sample_id);
          const parentExp = sample ? expMap.get(sample.experiment_id) : undefined;
          const meas = measMap.get(res.measurement_id);
          if (sample && parentExp) {
            seenIds.add(rawId);
            validIds.push(rawId);
            evidence.push({
              id: rawId,
              kind: "result",
              label: `${parentExp.code} · ${sample.label} · ${meas?.name ?? "Measurement"}`,
              href: `/experiments/${parentExp.id}?view=data#cell-${res.sample_id}-${res.measurement_id}`,
            });
          }
        }
      }

      const limitations = (stmt.limitations ?? [])
        .map((lim) => stripUuidsFromText(lim))
        .filter((lim) => lim.length > 0);
      let category = stmt.category;
      if (evidence.length === 0 && category !== "interpretation") {
        category = "interpretation";
        limitations.push("No verified record link attached");
      }

      const cleanedText = stripUuidsFromText(stmt.text);
      return {
        text: cleanedText || stmt.text,
        category,
        cited_ids: validIds,
        evidence,
        limitations,
      };
    }
  );

  return {
    model: provider.modelName,
    generatedAt: now.toISOString(),
    payload: {
      executive_summary: stripUuidsFromText(rawOverview.executive_summary),
      statements: verifiedStatements,
      counts: {
        experiments: input.experiments.length,
        samples: input.samples.length,
        confirmed_results: totalConfirmedResults,
        uploads: input.uploads.length,
        missing_gaps: totalMissingGaps,
        flagged_results: totalFlaggedResults,
      },
    },
  };
}
