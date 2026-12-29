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
import { stripUuidsFromText } from "@/lib/domain/text";
import { createGeminiProvider, type AiProvider } from "./client";
import {
  buildFallbackOverviewFromFacts,
  computeExperimentFacts,
  countOverviewWords,
  takeFirstSentence,
  toCompatibleStatements,
  type ComputedFact,
  type ExperimentFacts,
} from "./facts";
import { OVERVIEW_PROMPT_VERSION } from "./prompts/summary";
import type {
  StoredOverviewBullet,
  StoredOverviewPayload,
  SummaryOutput,
  VerifiedEvidenceLink,
} from "./schemas";

export { stripUuidsFromText };

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function maskEntityStrings(text: string, entityStrings: string[]): string {
  const unique = Array.from(
    new Set(entityStrings.map((s) => s.trim()).filter(Boolean))
  ).sort((a, b) => b.length - a.length);

  let masked = text;
  for (const token of unique) {
    const escaped = escapeRegex(token);
    const hasAlphaOrColon = /[A-Za-z_:]/.test(token);
    if (hasAlphaOrColon) {
      // Mask non-numeric labels/codes/measurements/filenames/timestamps cleanly
      const re = new RegExp(`(?<![A-Za-z0-9.])${escaped}(?![A-Za-z0-9.])`, "g");
      masked = masked.replace(re, " ");
    } else {
      // Purely numeric tokens (e.g. sample label "4.1" or "4.10") are only masked when explicitly labeled as a sample reference
      const re = new RegExp(
        `((?:samples?\\s+(?:[^\\s,;()]+\\s+(?:to|and|&|,)\\s+)*|sample\\s+#?|\\())(${escaped})(?![A-Za-z0-9.])`,
        "gi"
      );
      masked = masked.replace(re, "$1 ");
    }
  }
  return masked;
}

export function extractNumbersFromText(
  text: string,
  entityStrings: string[] = []
): number[] {
  const masked = maskEntityStrings(text, entityStrings);
  const numbers: number[] = [];
  const re = /[+-]?\d+(?:\.\d+)?/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(masked)) !== null) {
    const raw = match[0];
    const idx = match.index;
    const prevChar = idx > 0 ? masked[idx - 1] : "";
    let token = raw;
    // If preceded by a digit or word char, leading +/- is a range separator (e.g. "0.42-1.85"), not a sign
    if ((raw.startsWith("+") || raw.startsWith("-")) && /[A-Za-z0-9.]/.test(prevChar)) {
      token = raw.slice(1);
    }
    const parsed = Number(token);
    if (Number.isFinite(parsed)) {
      numbers.push(parsed);
    }
  }
  return numbers;
}

export function numbersAllowedByFacts(
  text: string,
  facts: ComputedFact[]
): boolean {
  const entityStrings = facts.flatMap((f) => f.allowedEntityStrings);
  const allowedNumbers = facts.flatMap((f) => f.allowedNumbers);
  const extracted = extractNumbersFromText(text, entityStrings);

  for (const num of extracted) {
    const ok = allowedNumbers.some((allowed) => Math.abs(allowed - num) <= 1e-9);
    if (!ok) {
      return false;
    }
  }
  return true;
}

function mergeFactEvidence(facts: ComputedFact[]): {
  cited_ids: string[];
  evidence: VerifiedEvidenceLink[];
} {
  const seenEv = new Set<string>();
  const evidence: VerifiedEvidenceLink[] = [];
  const seenId = new Set<string>();
  const cited_ids: string[] = [];

  for (const fact of facts) {
    for (const ev of fact.evidence) {
      const key = `${ev.kind}:${ev.id}:${ev.href}`;
      if (!seenEv.has(key)) {
        seenEv.add(key);
        evidence.push(ev);
      }
      if (!seenId.has(ev.id)) {
        seenId.add(ev.id);
        cited_ids.push(ev.id);
      }
    }
    for (const id of fact.citedRecordIds) {
      if (!seenId.has(id)) {
        seenId.add(id);
        cited_ids.push(id);
      }
    }
  }

  return { cited_ids, evidence };
}

export function verifyAiOverviewAgainstFacts(
  rawOverview: SummaryOutput,
  facts: ExperimentFacts
): StoredOverviewPayload {
  const factMap = new Map(facts.facts.map((f) => [f.factId, f]));
  const fallback = buildFallbackOverviewFromFacts(facts);

  let rejectedBullets = 0;

  const verifyList = (
    items: SummaryOutput["what_changed"],
    limit: number
  ): StoredOverviewBullet[] => {
    const verified: StoredOverviewBullet[] = [];
    for (const item of items) {
      if (verified.length >= limit) break;

      const cleanedText = stripUuidsFromText(item.text).replace(/\s+/g, " ").trim();
      if (!cleanedText) {
        rejectedBullets += 1;
        continue;
      }

      const uniqueFactIds = Array.from(
        new Set(item.fact_ids.map((id) => id.trim()).filter(Boolean))
      );
      if (uniqueFactIds.length === 0) {
        rejectedBullets += 1;
        continue;
      }

      // Reject any bullet citing an unknown fact ID
      const resolvedFacts: ComputedFact[] = [];
      let hasUnknownId = false;
      for (const fid of uniqueFactIds) {
        const match = factMap.get(fid);
        if (!match) {
          hasUnknownId = true;
          break;
        }
        resolvedFacts.push(match);
      }
      if (hasUnknownId) {
        rejectedBullets += 1;
        continue;
      }

      // Reject any bullet containing a number not present in its cited facts
      if (!numbersAllowedByFacts(cleanedText, resolvedFacts)) {
        rejectedBullets += 1;
        continue;
      }

      const { cited_ids, evidence } = mergeFactEvidence(resolvedFacts);
      verified.push({
        text: cleanedText,
        fact_ids: uniqueFactIds,
        cited_ids,
        evidence,
      });
    }
    return verified;
  };

  let whatChanged = verifyList(rawOverview.what_changed ?? [], 3);
  let checkBeforeTrusting = verifyList(rawOverview.check_before_trusting ?? [], 2);

  let headline = takeFirstSentence(rawOverview.headline);
  if (
    !headline ||
    !numbersAllowedByFacts(headline, facts.facts)
  ) {
    headline = fallback.headline ?? fallback.executive_summary;
  }

  // Enforce 80-word maximum across headline + what_changed + check_before_trusting
  while (
    countOverviewWords(headline, whatChanged, checkBeforeTrusting) > 80 &&
    (whatChanged.length > 0 || checkBeforeTrusting.length > 0)
  ) {
    if (checkBeforeTrusting.length > whatChanged.length && checkBeforeTrusting.length > 0) {
      checkBeforeTrusting = checkBeforeTrusting.slice(0, -1);
    } else if (whatChanged.length > 0) {
      whatChanged = whatChanged.slice(0, -1);
    } else {
      checkBeforeTrusting = checkBeforeTrusting.slice(0, -1);
    }
  }

  const wordCount = countOverviewWords(headline, whatChanged, checkBeforeTrusting);
  if (wordCount > 80) {
    const words = headline.split(/\s+/).slice(0, 80);
    headline = `${words.join(" ").replace(/[.!?]+$/, "")}.`;
  }

  const statements = toCompatibleStatements(whatChanged, checkBeforeTrusting);

  return {
    headline,
    what_changed: whatChanged,
    check_before_trusting: checkBeforeTrusting,
    source: "ai",
    word_count: countOverviewWords(headline, whatChanged, checkBeforeTrusting),
    rejected_bullets: rejectedBullets,
    executive_summary: headline,
    statements,
    prompt_version: OVERVIEW_PROMPT_VERSION,
    counts: {
      samples: facts.counts.samples,
      confirmed_results: facts.counts.confirmedResults,
      uploads: facts.counts.uploads,
      missing_gaps: facts.counts.missing,
      flagged_results: facts.counts.flagged,
    },
  };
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

  const facts = computeExperimentFacts({
    experiment: input.experiment,
    samples: input.samples,
    measurements: input.measurements,
    results: input.results,
    expectations: input.expectations,
    uploads: input.uploads,
    profiles: input.profiles,
    now: input.now,
  });

  const aiContext = {
    experiment: {
      code: input.experiment.code,
      name: input.experiment.name,
    },
    has_enough_data_for_trend: facts.hasEnoughDataForTrend,
    facts: facts.facts.map((f) => ({
      fact_id: f.factId,
      kind: f.kind,
      text: f.text,
      numbers: f.allowedNumbers,
      entities: f.allowedEntityStrings,
    })),
  };

  const rawOverview = await provider.generateOverview({
    contextJson: JSON.stringify(aiContext),
  });

  const payload = verifyAiOverviewAgainstFacts(rawOverview, facts);

  return {
    model: provider.modelName,
    payload,
  };
}

export async function resolveExperimentOverview(
  input: Parameters<typeof generateAiSummary>[0]
): Promise<{
  payload: StoredOverviewPayload;
  model: string;
  mode: "ai" | "ai_off" | "ai_failed_fallback";
  error?: string;
}> {
  const facts = computeExperimentFacts({
    experiment: input.experiment,
    samples: input.samples,
    measurements: input.measurements,
    results: input.results,
    expectations: input.expectations,
    uploads: input.uploads,
    profiles: input.profiles,
    now: input.now,
  });

  const provider = input.provider ?? createGeminiProvider();
  if (!provider.isEnabled()) {
    return {
      payload: buildFallbackOverviewFromFacts(facts),
      model: "facts-fallback",
      mode: "ai_off",
    };
  }

  try {
    const res = await generateAiSummary({ ...input, provider });
    const hasBullets =
      (res.payload.what_changed?.length ?? 0) > 0 ||
      (res.payload.check_before_trusting?.length ?? 0) > 0;
    if (!hasBullets && facts.facts.length > 0) {
      return {
        payload: buildFallbackOverviewFromFacts(facts),
        model: "facts-fallback",
        mode: "ai_failed_fallback",
        error: "All AI overview bullets were rejected during verification.",
      };
    }
    return {
      payload: res.payload,
      model: res.model,
      mode: "ai",
    };
  } catch (err) {
    return {
      payload: buildFallbackOverviewFromFacts(facts),
      model: "facts-fallback",
      mode: "ai_failed_fallback",
      error: err instanceof Error ? err.message : "AI overview generation failed.",
    };
  }
}
