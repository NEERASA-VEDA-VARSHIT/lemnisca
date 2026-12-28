import type { ExtractionOutput, SummaryOutput } from "./schemas";

export interface AiProvider {
  isEnabled(): boolean;
  extract(file: { bytes: Uint8Array; mime: string }, context: unknown): Promise<ExtractionOutput>;
  summarise(context: unknown): Promise<SummaryOutput>;
}

export function isAiEnabled(): boolean {
  return process.env.AI_ENABLED === "true" && Boolean(process.env.GEMINI_API_KEY);
}
