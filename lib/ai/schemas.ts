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

export const overviewStatementSchema = z.object({
  text: z.string().min(1),
  category: z.enum(["summary", "observation", "warning", "interpretation"]),
  cited_ids: z.array(z.string()).default([]),
  limitations: z.array(z.string()).optional().default([]),
});

export const summaryOutputSchema = z.object({
  executive_summary: z.string().min(1),
  statements: z.array(overviewStatementSchema).min(1),
});

export type ExtractionOutput = z.infer<typeof extractionOutputSchema>;
export type ExtractionItem = z.infer<typeof extractionItemSchema>;
export type SummaryOutput = z.infer<typeof summaryOutputSchema>;
export type OverviewStatementRaw = z.infer<typeof overviewStatementSchema>;

export interface VerifiedEvidenceLink {
  id: string;
  kind: "result" | "upload" | "sample" | "comment";
  label: string;
  href: string;
}

export interface StoredOverviewStatement {
  text: string;
  category: "summary" | "observation" | "warning" | "interpretation";
  cited_ids: string[];
  evidence: VerifiedEvidenceLink[];
  limitations: string[];
}

export interface StoredOverviewPayload {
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
