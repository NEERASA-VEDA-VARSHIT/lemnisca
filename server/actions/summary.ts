"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isAiEnabled } from "@/lib/ai/client";
import { generateAiSummary } from "@/lib/ai/summary";
import { createSupabaseServerClient } from "@/lib/db/client";
import { getExperimentDetail } from "@/lib/db/queries";
import { requireSession } from "./projects";

export async function generateExperimentSummary(input: {
  experimentId: string;
}): Promise<{ ok: boolean; error?: string }> {
  await requireSession();
  const parsed = z
    .object({ experimentId: z.string().uuid() })
    .safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Invalid experiment ID" };
  }

  if (!isAiEnabled()) {
    return {
      ok: false,
      error:
        "AI overview is disabled (AI_ENABLED=false). Showing computed facts instead.",
    };
  }

  const detail = await getExperimentDetail(parsed.data.experimentId);
  if (!detail.experiment) {
    return { ok: false, error: "Experiment not found." };
  }

  try {
    const { payload, model } = await generateAiSummary({
      experiment: detail.experiment,
      samples: detail.samples,
      measurements: detail.measurements,
      results: detail.results,
      expectations: detail.expectations,
      uploads: detail.uploads,
      suggestionsByUploadId: detail.suggestionsByUploadId,
      comments: detail.comments,
      profiles: detail.profiles,
    });

    const hasBullets =
      (payload.what_changed?.length ?? 0) > 0 ||
      (payload.check_before_trusting?.length ?? 0) > 0;
    if (!hasBullets && (payload.rejected_bullets ?? 0) > 0) {
      return {
        ok: false,
        error:
          "AI output failed number/fact verification; showing computed facts instead.",
      };
    }

    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.from("summaries").insert({
      experiment_id: detail.experiment.id,
      sentences: payload,
      model,
      stale: false,
    });

    if (error) {
      return { ok: false, error: error.message };
    }

    revalidatePath(`/experiments/${detail.experiment.id}`);
    return { ok: true };
  } catch (err) {
    // Preserve any previous successful summary on regeneration failure
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Failed to generate AI overview. Showing computed facts instead.",
    };
  }
}

export async function saveHumanSummary(input: {
  experimentId: string;
  humanSummary: string;
}): Promise<{ ok: boolean; error?: string }> {
  await requireSession();
  const parsed = z
    .object({
      experimentId: z.string().uuid(),
      humanSummary: z.string().trim().max(4000),
    })
    .safeParse(input);

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid summary",
    };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("experiments")
    .update({ human_summary: parsed.data.humanSummary || null })
    .eq("id", parsed.data.experimentId);

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath(`/experiments/${parsed.data.experimentId}`);
  return { ok: true };
}
