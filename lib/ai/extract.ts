import type { ExtractionOutput } from "./schemas";
import { isAiEnabled } from "./client";

export async function extractFromUpload(): Promise<ExtractionOutput> {
  if (!isAiEnabled()) {
    throw new Error("AI extraction is disabled (AI_ENABLED=false). Use manual entry.");
  }
  throw new Error("AI extraction is implemented in Phase 5.");
}
