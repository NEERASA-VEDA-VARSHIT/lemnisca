import { z } from "zod";

export const extractionItemSchema = z.object({
  sample_label: z.string().nullable(),
  matched: z.boolean(),
  sampled_at: z.string().nullable(),
  measurement: z.string(),
  raw_value: z.number().nullable(),
  dilution: z.number().nullable(),
  unit: z.string().nullable(),
  confidence: z.number().min(0).max(1),
  note: z.string().nullable(),
});

export const extractionOutputSchema = z.object({
  items: z.array(extractionItemSchema),
});

export const summarySentenceSchema = z.object({
  text: z.string(),
  cited_ids: z.array(z.string()),
});

export const summaryOutputSchema = z.object({
  sentences: z.array(summarySentenceSchema),
});

export type ExtractionOutput = z.infer<typeof extractionOutputSchema>;
export type SummaryOutput = z.infer<typeof summaryOutputSchema>;
