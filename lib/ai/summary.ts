import type { SummaryOutput } from "./schemas";
import { isAiEnabled } from "./client";

export async function generateAiSummary(): Promise<SummaryOutput> {
  if (!isAiEnabled()) {
    throw new Error("AI summary is disabled (AI_ENABLED=false).");
  }
  throw new Error("AI summary is implemented in Phase 6.");
}
