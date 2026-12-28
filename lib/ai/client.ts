import dns from "node:dns";
import { EXTRACTION_SYSTEM_PROMPT } from "./prompts/extract";

try {
  // Prefer IPv4 on networks where IPv6 HTTP/2 sockets reset or stall
  dns.setDefaultResultOrder("ipv4first");
} catch {
  // Ignore in environments where setDefaultResultOrder is unavailable
}
import { OVERVIEW_SYSTEM_PROMPT } from "./prompts/summary";
import {
  extractionOutputSchema,
  summaryOutputSchema,
  type ExtractionOutput,
  type SummaryOutput,
} from "./schemas";

export interface AiExtractInput {
  bytes: Uint8Array;
  mime: string;
  filename: string;
  contextJson: string;
}

export interface AiOverviewInput {
  contextJson: string;
}

export interface AiProvider {
  readonly modelName: string;
  isEnabled(): boolean;
  extractDocument(input: AiExtractInput): Promise<ExtractionOutput>;
  generateOverview(input: AiOverviewInput): Promise<SummaryOutput>;
}

export function getGeminiModelName(): string {
  return process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
}

export function isAiEnabled(): boolean {
  return process.env.AI_ENABLED === "true" && Boolean(process.env.GEMINI_API_KEY?.trim());
}

function extractJsonTextFromGeminiResponse(body: unknown): string {
  const candidates = (body as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> })
    ?.candidates;
  const text = candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text || typeof text !== "string") {
    throw new Error("Gemini API returned an empty response.");
  }
  const trimmed = text.trim();
  if (trimmed.startsWith("```")) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();
  }
  return trimmed;
}

async function callGeminiRest(input: {
  model: string;
  systemPrompt: string;
  userParts: Array<Record<string, unknown>>;
}): Promise<unknown> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(input.model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const payload = JSON.stringify({
    system_instruction: {
      parts: [{ text: input.systemPrompt }],
    },
    contents: [
      {
        role: "user",
        parts: input.userParts,
      },
    ],
    generationConfig: {
      temperature: 0.1,
      responseMimeType: "application/json",
    },
  });

  let res: Response | null = null;
  let lastFetchErr: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(45000),
        body: payload,
      });
      break;
    } catch (err) {
      lastFetchErr = err;
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 400));
      }
    }
  }

  if (!res) {
    throw lastFetchErr instanceof Error
      ? lastFetchErr
      : new Error("Network error calling Gemini API.");
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(
      `Gemini API error (${res.status}): ${errText.slice(0, 240) || res.statusText}`
    );
  }

  const json = (await res.json()) as unknown;
  const rawText = extractJsonTextFromGeminiResponse(json);
  return JSON.parse(rawText);
}

export function createGeminiProvider(): AiProvider {
  const modelName = getGeminiModelName();
  return {
    modelName,
    isEnabled: isAiEnabled,
    async extractDocument(input: AiExtractInput): Promise<ExtractionOutput> {
      const base64Data = Buffer.from(input.bytes).toString("base64");
      const rawJson = await callGeminiRest({
        model: modelName,
        systemPrompt: EXTRACTION_SYSTEM_PROMPT,
        userParts: [
          {
            text: `Extract lab measurements from "${input.filename}" into JSON matching: {document_summary: string, items: [{sample_label: string|null, matched: boolean, sampled_at: string|null, measurement: string, raw_value: number|null, dilution: number|null, unit: string|null, source_location: string|null, evidence: string|null, confidence: number, note: string|null}], unresolved_questions: string[]}.\n\nExperiment context:\n${input.contextJson}`,
          },
          {
            inline_data: {
              mime_type: input.mime,
              data: base64Data,
            },
          },
        ],
      });
      return extractionOutputSchema.parse(rawJson);
    },
    async generateOverview(input: AiOverviewInput): Promise<SummaryOutput> {
      const rawJson = await callGeminiRest({
        model: modelName,
        systemPrompt: OVERVIEW_SYSTEM_PROMPT,
        userParts: [
          {
            text: `Generate an experiment overview JSON matching: {executive_summary: string, statements: [{text: string, category: "summary"|"observation"|"warning"|"interpretation", cited_ids: string[], limitations: string[]}]}.\n\nEvidence package:\n${input.contextJson}`,
          },
        ],
      });
      return summaryOutputSchema.parse(rawJson);
    },
  };
}
