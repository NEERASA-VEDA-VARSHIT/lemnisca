import type {
  Experiment,
  ExpectationRow,
  Measurement,
  Profile,
  ResultRow,
  Sample,
  SuggestionRow,
  UploadRow,
} from "@/lib/db/types";
import { createGeminiProvider, type AiProvider } from "./client";
import {
  buildExperimentEvidencePackage,
  type CommentContextRow,
} from "./context";
import { OVERVIEW_PROMPT_VERSION } from "./prompts/summary";
import type {
  StoredOverviewPayload,
  StoredOverviewStatement,
  VerifiedEvidenceLink,
} from "./schemas";

const UUID_REGEX =
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;

export function stripUuidsFromText(text: string): string {
  return text
    .replace(UUID_REGEX, "")
    .replace(/\(\s*(?:id\s*:?\s*)?\)/gi, "")
    .replace(/\[\s*(?:id\s*:?\s*)?\]/gi, "")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .trim();
}

export async function generateAiSummary(input: {
  experiment: Experiment;
  samples: Sample[];
  measurements: Measurement[];
  results: ResultRow[];
  expectations: ExpectationRow[];
  uploads: UploadRow[];
  suggestionsByUploadId?: Map<string, SuggestionRow>;
  comments?: Array<{
    id: string;
    result_id: string | null;
    author_id: string | null;
    body: string;
    created_at: string;
  }>;
  profiles: Profile[];
  provider?: AiProvider;
  now?: Date;
}): Promise<{ payload: StoredOverviewPayload; model: string }> {
  const provider = input.provider ?? createGeminiProvider();
  if (!provider.isEnabled()) {
    throw new Error("AI overview is disabled (AI_ENABLED=false).");
  }

  const evidencePackage = buildExperimentEvidencePackage({
    experiment: input.experiment,
    samples: input.samples,
    measurements: input.measurements,
    results: input.results,
    expectations: input.expectations,
    uploads: input.uploads,
    suggestionsByUploadId: input.suggestionsByUploadId,
    comments: input.comments,
    profiles: input.profiles,
    now: input.now,
  });

  const rawOverview = await provider.generateOverview({
    contextJson: JSON.stringify(evidencePackage),
  });

  // Build authoritative lookup maps for ONLY this authorized experiment
  const sampleMap = new Map(input.samples.map((s) => [s.id, s]));
  const measMap = new Map(input.measurements.map((m) => [m.id, m]));
  const resultMap = new Map(input.results.map((r) => [r.id, r]));
  const uploadMap = new Map(input.uploads.map((u) => [u.id, u]));
  const commentMap = new Map<string, CommentContextRow>(
    evidencePackage.comments.map((c) => [c.id, c])
  );

  const verifiedStatements: StoredOverviewStatement[] = rawOverview.statements.map(
    (stmt) => {
      const seenIds = new Set<string>();
      const validIds: string[] = [];
      const evidence: VerifiedEvidenceLink[] = [];

      for (const rawId of stmt.cited_ids) {
        if (seenIds.has(rawId)) continue;

        const res = resultMap.get(rawId);
        if (res) {
          seenIds.add(rawId);
          validIds.push(rawId);
          const sLabel = sampleMap.get(res.sample_id)?.label ?? "Sample";
          const mName = measMap.get(res.measurement_id)?.name ?? "Measurement";
          evidence.push({
            id: rawId,
            kind: "result",
            label: `${sLabel} · ${mName}`,
            href: `#cell-${res.sample_id}-${res.measurement_id}`,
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

        const sample = sampleMap.get(rawId);
        if (sample) {
          seenIds.add(rawId);
          validIds.push(rawId);
          evidence.push({
            id: rawId,
            kind: "sample",
            label: `Sample: ${sample.label}`,
            href: `#sample-${sample.id}`,
          });
          continue;
        }

        const comment = commentMap.get(rawId);
        if (comment) {
          seenIds.add(rawId);
          validIds.push(rawId);
          evidence.push({
            id: rawId,
            kind: "comment",
            label: "Lab comment",
            href: `#experiment-overview`,
          });
        }
        // Any unknown/hallucinated ID is silently dropped per CLAUDE.md Section 10.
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

  const missingGaps = evidencePackage.gaps.filter((g) => g.status === "missing").length;
  const flaggedResults = input.results.filter(
    (r) => r.is_primary && r.flagged
  ).length;

  return {
    model: provider.modelName,
    payload: {
      executive_summary: stripUuidsFromText(rawOverview.executive_summary),
      statements: verifiedStatements,
      prompt_version: OVERVIEW_PROMPT_VERSION,
      counts: {
        samples: input.samples.length,
        confirmed_results: evidencePackage.confirmed_results.length,
        uploads: input.uploads.length,
        missing_gaps: missingGaps,
        flagged_results: flaggedResults,
      },
    },
  };
}
