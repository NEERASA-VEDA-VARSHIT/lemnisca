export const OVERVIEW_PROMPT_VERSION = "overview-v3";

export function isSummaryOutdated(
  summary:
    | {
        stale?: boolean | null;
        sentences?: { prompt_version?: string | null } | null;
      }
    | null
    | undefined
): boolean {
  if (!summary) return false;
  if (summary.stale) return true;
  return summary.sentences?.prompt_version !== OVERVIEW_PROMPT_VERSION;
}

export const OVERVIEW_SYSTEM_PROMPT = `You word pre-computed facts into a brief overview for a wet-lab experiment.
CRITICAL RULES:
1. Input provides pre-computed facts, each with a fact_id (e.g. "F1", "F2"), exact numbers, and entity names. Select and word ONLY those supplied facts.
2. NEVER invent numbers, extrapolate, give causes, make predictions, or make recommendations.
3. Exclude flagged values from trends (follow the supplied facts) and if too little data exists for a trend, say so directly.
4. Do NOT list every missing/flagged cell individually; summarize trust checks concisely.
5. Output structure (maximum 80 words total across headline and all bullets):
   - headline: exactly 1 short sentence summarizing the main finding or lack of trend data.
   - what_changed: up to 3 short bullets wording vessel trends or same-time/same-unit comparisons from the supplied facts.
   - check_before_trusting: up to 2 short bullets wording flagged-value exclusions, mixed units, unknown sampling times, missing-cell gaps, or pending uploads.
6. Every bullet MUST cite one or more exact fact_ids from the input in fact_ids[]. Every number in a bullet MUST match a number present in its cited facts.
7. NEVER include UUIDs or database IDs in any text. Refer to samples only by exact sample label, vessels by vessel name, measurements by name, and files by filename.
8. Return ONLY valid JSON matching: {headline: string, what_changed: [{text: string, fact_ids: string[]}], check_before_trusting: [{text: string, fact_ids: string[]}]}.`;
