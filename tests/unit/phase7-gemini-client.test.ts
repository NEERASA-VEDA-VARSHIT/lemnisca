import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createGeminiProvider,
  EXTRACTION_RESPONSE_SCHEMA,
  SUMMARY_RESPONSE_SCHEMA,
} from "@/lib/ai/client";

function geminiOkResponse(payload: unknown): Response {
  return new Response(
    JSON.stringify({
      candidates: [
        {
          content: {
            parts: [{ text: JSON.stringify(payload) }],
          },
        },
      ],
    }),
    {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }
  );
}

function geminiErrResponse(status: number, body: string): Response {
  return new Response(body, {
    status,
    statusText: `HTTP ${status}`,
    headers: { "Content-Type": "text/plain" },
  });
}

describe("Gemini REST client hardening", () => {
  const originalKey = process.env.GEMINI_API_KEY;
  const originalAiEnabled = process.env.AI_ENABLED;

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = originalKey;
    }
    if (originalAiEnabled === undefined) {
      delete process.env.AI_ENABLED;
    } else {
      process.env.AI_ENABLED = originalAiEnabled;
    }
  });

  it("sends x-goog-api-key header (never in URL) and includes generationConfig responseSchema for both calls", async () => {
    process.env.GEMINI_API_KEY = "test-secret-gemini-key";
    process.env.AI_ENABLED = "true";

    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), init: init ?? {} });
      if (calls.length === 1) {
        return geminiOkResponse({
          document_summary: "Synthetic PDF extracted.",
          items: [
            {
              sample_label: "4.1",
              matched: true,
              sampled_at: null,
              measurement: "OD600",
              raw_value: 0.42,
              dilution: 1,
              unit: "AU",
              source_location: "Page 1",
              evidence: "4.1 OD600 0.42 AU",
              confidence: 0.95,
              note: null,
            },
          ],
          unresolved_questions: [],
        });
      }
      return geminiOkResponse({
        headline: "Flask-A OD600 rose over 8 h.",
        what_changed: [{ text: "OD600 increased by 0.5 AU.", fact_ids: ["F1"] }],
        check_before_trusting: [],
      });
    });

    const provider = createGeminiProvider({
      fetchFn: fetchMock as unknown as typeof fetch,
      retryDelayMs: 5,
    });

    const extracted = await provider.extractDocument({
      bytes: new Uint8Array([1, 2, 3]),
      mime: "application/pdf",
      filename: "report.pdf",
      contextJson: "{}",
    });
    expect(extracted.items).toHaveLength(1);

    const overview = await provider.generateOverview({
      contextJson: '{"facts":[]}',
    });
    expect(overview.headline).toContain("OD600");

    expect(calls).toHaveLength(2);
    for (const [idx, call] of calls.entries()) {
      expect(call.url).not.toContain("key=");
      expect(call.url).not.toContain("test-secret-gemini-key");
      expect(call.url).toMatch(
        /^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models\/[^?]+:generateContent$/
      );

      const headers = call.init.headers as Record<string, string>;
      expect(headers["x-goog-api-key"]).toBe("test-secret-gemini-key");
      expect(headers["Content-Type"]).toBe("application/json");

      const parsedBody = JSON.parse(String(call.init.body)) as {
        generationConfig: {
          responseMimeType: string;
          responseSchema: unknown;
        };
      };
      expect(parsedBody.generationConfig.responseMimeType).toBe("application/json");
      expect(parsedBody.generationConfig.responseSchema).toEqual(
        idx === 0 ? EXTRACTION_RESPONSE_SCHEMA : SUMMARY_RESPONSE_SCHEMA
      );
    }
  });

  it("retries once with short backoff on 429, 500, and 503, and fails after the single retry", async () => {
    process.env.GEMINI_API_KEY = "test-secret-gemini-key";
    process.env.AI_ENABLED = "true";

    for (const status of [429, 500, 503] as const) {
      let attemptCount = 0;
      const fetchSuccessOnRetry = vi.fn(async () => {
        attemptCount += 1;
        if (attemptCount === 1) {
          return geminiErrResponse(status, `transient ${status}`);
        }
        return geminiOkResponse({
          headline: "Recovered after retry.",
          what_changed: [{ text: "Fact F1 selected.", fact_ids: ["F1"] }],
          check_before_trusting: [],
        });
      });

      const provider = createGeminiProvider({
        fetchFn: fetchSuccessOnRetry as unknown as typeof fetch,
        retryDelayMs: 25,
      });

      const t0 = Date.now();
      const res = await provider.generateOverview({ contextJson: "{}" });
      const elapsed = Date.now() - t0;

      expect(attemptCount).toBe(2);
      expect(res.headline).toBe("Recovered after retry.");
      expect(elapsed).toBeGreaterThanOrEqual(15);

      // Persistent retryable error stops after 1 retry (2 total attempts)
      const persistentFail = vi.fn(async () =>
        geminiErrResponse(status, `persistent ${status}`)
      );
      const failingProvider = createGeminiProvider({
        fetchFn: persistentFail as unknown as typeof fetch,
        retryDelayMs: 1,
      });

      await expect(
        failingProvider.generateOverview({ contextJson: "{}" })
      ).rejects.toThrow(`Gemini API error (${status})`);
      expect(persistentFail).toHaveBeenCalledTimes(2);
    }
  });

  it("does not retry on 400/401 and still enforces zod validation on malformed AI JSON", async () => {
    process.env.GEMINI_API_KEY = "test-secret-gemini-key";
    process.env.AI_ENABLED = "true";

    const badRequestFetch = vi.fn(async () =>
      geminiErrResponse(400, "invalid schema")
    );
    const provider400 = createGeminiProvider({
      fetchFn: badRequestFetch as unknown as typeof fetch,
      retryDelayMs: 5,
    });
    await expect(
      provider400.generateOverview({ contextJson: "{}" })
    ).rejects.toThrow("Gemini API error (400)");
    expect(badRequestFetch).toHaveBeenCalledTimes(1);

    const malformedZodFetch = vi.fn(async () =>
      geminiOkResponse({
        headline: "", // violates z.string().min(1)
        what_changed: [],
      })
    );
    const providerZod = createGeminiProvider({
      fetchFn: malformedZodFetch as unknown as typeof fetch,
      retryDelayMs: 5,
    });
    await expect(
      providerZod.generateOverview({ contextJson: "{}" })
    ).rejects.toThrow();
    expect(malformedZodFetch).toHaveBeenCalledTimes(1);
  });
});
