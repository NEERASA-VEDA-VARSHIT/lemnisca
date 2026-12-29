import { z } from "zod";

export const extractionItemSchema = z.object({
  sample_label: z.string().nullable(),
  matched: z.boolean(),
  sampled_at: z.string().nullable(),
  measurement: z.string(),
  raw_value: z.number().nullable(),
  dilution: z.number().nullable(),
  unit: z.string().nullable(),
  source_location: z.string().nullable().optional(),
  evidence: z.string().nullable().optional(),
  confidence: z.number().min(0).max(1),
  note: z.string().nullable(),
});

export const extractionOutputSchema = z.object({
  document_summary: z.string().optional().default(""),
  items: z.array(extractionItemSchema),
  unresolved_questions: z.array(z.string()).optional().default([]),
});

export const overviewBulletSchema = z.object({
  text: z.string().min(1),
  fact_ids: z.array(z.string().min(1)).default([]),
});

export const summaryOutputSchema = z.object({
  headline: z.string().min(1),
  what_changed: z.array(overviewBulletSchema).default([]),
  check_before_trusting: z.array(overviewBulletSchema).default([]),
});

export type ExtractionOutput = z.infer<typeof extractionOutputSchema>;
export type ExtractionItem = z.infer<typeof extractionItemSchema>;
export type SummaryOutput = z.infer<typeof summaryOutputSchema>;
export type OverviewBulletRaw = z.infer<typeof overviewBulletSchema>;

export interface VerifiedEvidenceLink {
  id: string;
  kind: "result" | "upload" | "sample" | "comment";
  label: string;
  href: string;
}

export interface StoredOverviewBullet {
  text: string;
  fact_ids: string[];
  cited_ids: string[];
  evidence: VerifiedEvidenceLink[];
}

export interface StoredOverviewStatement {
  text: string;
  category: "summary" | "observation" | "warning" | "interpretation";
  cited_ids: string[];
  evidence: VerifiedEvidenceLink[];
  limitations: string[];
}

export interface StoredOverviewPayload {
  headline?: string;
  what_changed?: StoredOverviewBullet[];
  check_before_trusting?: StoredOverviewBullet[];
  source?: "ai" | "facts_fallback";
  word_count?: number;
  rejected_bullets?: number;
  executive_summary: string;
  statements: StoredOverviewStatement[];
  prompt_version: string;
  counts: {
    samples: number;
    confirmed_results: number;
    uploads: number;
    missing_gaps: number;
    flagged_results: number;
  };
}
