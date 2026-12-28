import type {
  Experiment,
  Measurement,
  Sample,
  SuggestionItemPayload,
  SuggestionPayload,
} from "@/lib/db/types";
import { formatIst } from "@/lib/domain/time";
import { matchMeasurement } from "@/lib/parsers/paste";
import { createGeminiProvider, type AiProvider } from "./client";
import { EXTRACTION_PROMPT_VERSION } from "./prompts/extract";

export async function extractFromUpload(input: {
  experiment: Pick<Experiment, "code" | "name" | "human_summary">;
  filename: string;
  mime: string;
  bytes: Uint8Array;
  samples: Sample[];
  measurements: Measurement[];
  provider?: AiProvider;
}): Promise<{ payload: SuggestionPayload; model: string }> {
  const provider = input.provider ?? createGeminiProvider();
  if (!provider.isEnabled()) {
    throw new Error(
      "AI extraction is disabled (AI_ENABLED=false). Use manual entry."
    );
  }

  const context = {
    experiment: {
      code: input.experiment.code,
      name: input.experiment.name,
      notes: input.experiment.human_summary,
    },
    samples: input.samples.map((s) => ({
      label: s.label,
      vessel: s.vessel,
      sampled_at_ist: s.sampled_at ? formatIst(s.sampled_at) : null,
    })),
    measurements: input.measurements.map((m) => ({
      name: m.name,
      unit: m.unit,
      aliases: m.aliases,
    })),
  };

  const extraction = await provider.extractDocument({
    bytes: input.bytes,
    mime: input.mime,
    filename: input.filename,
    contextJson: JSON.stringify(context),
  });

  const sampleByLabel = new Map(input.samples.map((s) => [s.label, s]));
  const seenCells = new Map<string, number>();

  const items: SuggestionItemPayload[] = extraction.items.map((item, idx) => {
    const rowNumber = idx + 1;
    const warnings: string[] = [];

    const exactSample = item.sample_label
      ? sampleByLabel.get(item.sample_label) ?? null
      : null;
    const matchedMeasurement = matchMeasurement(
      item.measurement,
      input.measurements
    );

    if (!item.sample_label) {
      warnings.push("No sample label detected");
    } else if (!exactSample) {
      warnings.push(
        `Sample "${item.sample_label}" is not an exact match — verify before confirming`
      );
    }

    if (!matchedMeasurement) {
      warnings.push(
        `Measurement "${item.measurement}" did not match configured measurements`
      );
    }

    if (item.raw_value === null) {
      warnings.push("No numeric reading extracted");
    } else if (item.raw_value < 0) {
      warnings.push("Negative reading extracted — verify sign");
    }

    if (!item.evidence) {
      warnings.push("No verbatim source quote provided");
    }

    if (exactSample && matchedMeasurement) {
      const key = `${exactSample.id}:${matchedMeasurement.id}`;
      const prevRow = seenCells.get(key);
      if (prevRow !== undefined) {
        warnings.push(`Duplicate cell in file (also item #${prevRow})`);
      } else {
        seenCells.set(key, rowNumber);
      }
    }

    const dilution = item.dilution && item.dilution > 0 ? item.dilution : 1;
    const canConfirm = Boolean(
      exactSample && matchedMeasurement && item.raw_value !== null
    );

    return {
      rowIndex: rowNumber,
      sourceLocation: item.source_location || `Extracted item #${rowNumber}`,
      extractedSampleLabel: item.sample_label,
      extractedMeasurement: item.measurement,
      rawValue: item.raw_value,
      valueText: null,
      dilution,
      unit: item.unit || matchedMeasurement?.unit || null,
      note: item.note,
      evidence: item.evidence ?? null,
      confidence: item.confidence,
      matched: Boolean(exactSample),
      proposedSampleId: exactSample?.id ?? null,
      proposedMeasurementId: matchedMeasurement?.id ?? null,
      warnings,
      decision: canConfirm ? "confirm" : "skip",
    };
  });

  // Sort lower-confidence or unresolved items with clear visibility while preserving order
  return {
    model: provider.modelName,
    payload: {
      kind: "ai_extracted",
      parser: "gemini",
      promptVersion: EXTRACTION_PROMPT_VERSION,
      documentSummary: extraction.document_summary,
      unresolvedQuestions: extraction.unresolved_questions,
      items,
    },
  };
}
