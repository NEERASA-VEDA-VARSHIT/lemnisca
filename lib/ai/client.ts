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

export interface GeminiClientOptions {
  fetchFn?: typeof fetch;
  retryDelayMs?: number;
}

const DEFAULT_RETRY_BACKOFF_MS = 350;
const RETRYABLE_HTTP_STATUSES = new Set([429, 500, 503]);

export const EXTRACTION_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    document_summary: { type: "STRING" },
    items: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          sample_label: { type: "STRING", nullable: true },
          matched: { type: "BOOLEAN" },
          sampled_at: { type: "STRING", nullable: true },
          measurement: { type: "STRING" },
          raw_value: { type: "NUMBER", nullable: true },
          dilution: { type: "NUMBER", nullable: true },
          unit: { type: "STRING", nullable: true },
          source_location: { type: "STRING", nullable: true },
          evidence: { type: "STRING", nullable: true },
          confidence: { type: "NUMBER" },
          note: { type: "STRING", nullable: true },
        },
        required: [
          "sample_label",
          "matched",
          "sampled_at",
          "measurement",
          "raw_value",
          "dilution",
          "unit",
          "source_location",
          "evidence",
          "confidence",
          "note",
        ],
      },
    },
    unresolved_questions: {
      type: "ARRAY",
      items: { type: "STRING" },
    },
  },
  required: ["document_summary", "items", "unresolved_questions"],
} as const;

export const SUMMARY_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    headline: { type: "STRING" },
    what_changed: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          text: { type: "STRING" },
          fact_ids: {
            type: "ARRAY",
            items: { type: "STRING" },
          },
        },
        required: ["text", "fact_ids"],
      },
    },
    check_before_trusting: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          text: { type: "STRING" },
          fact_ids: {
            type: "ARRAY",
            items: { type: "STRING" },
          },
        },
        required: ["text", "fact_ids"],
      },
    },
  },
  required: ["headline", "what_changed", "check_before_trusting"],
} as const;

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

async function waitBackoff(ms: number): Promise<void> {
  if (ms <= 0) return;
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function callGeminiRest(input: {
  model: string;
  systemPrompt: string;
  userParts: Array<Record<string, unknown>>;
  responseSchema: Record<string, unknown>;
  fetchFn?: typeof fetch;
  retryDelayMs?: number;
}): Promise<unknown> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  const fetchImpl = input.fetchFn ?? fetch;
  const backoffMs = input.retryDelayMs ?? DEFAULT_RETRY_BACKOFF_MS;
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(input.model)}:generateContent`;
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
      responseSchema: input.responseSchema,
    },
  });

  let res: Response | null = null;
  let lastFetchErr: unknown = null;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      res = await fetchImpl(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        signal: AbortSignal.timeout(45000),
        body: payload,
      });

      if (RETRYABLE_HTTP_STATUSES.has(res.status) && attempt === 0) {
        await res.body?.cancel?.().catch(() => {});
        await waitBackoff(backoffMs);
        continue;
      }
      break;
    } catch (err) {
      lastFetchErr = err;
      if (attempt === 0) {
        await waitBackoff(backoffMs);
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

export function createGeminiProvider(options?: GeminiClientOptions): AiProvider {
  const modelName = getGeminiModelName();
  return {
    modelName,
    isEnabled: isAiEnabled,
    async extractDocument(input: AiExtractInput): Promise<ExtractionOutput> {
      const base64Data = Buffer.from(input.bytes).toString("base64");
      const rawJson = await callGeminiRest({
        model: modelName,
        systemPrompt: EXTRACTION_SYSTEM_PROMPT,
        responseSchema: EXTRACTION_RESPONSE_SCHEMA,
        fetchFn: options?.fetchFn,
        retryDelayMs: options?.retryDelayMs,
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
        responseSchema: SUMMARY_RESPONSE_SCHEMA,
        fetchFn: options?.fetchFn,
        retryDelayMs: options?.retryDelayMs,
        userParts: [
          {
            text: `Generate an experiment overview (max 80 words total) matching: {headline: string, what_changed: [{text: string, fact_ids: string[]}], check_before_trusting: [{text: string, fact_ids: string[]}]}.\n\nComputed facts:\n${input.contextJson}`,
          },
        ],
      });
      return summaryOutputSchema.parse(rawJson);
    },
  };
}
