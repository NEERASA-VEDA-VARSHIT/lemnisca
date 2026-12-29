"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isAiEnabled } from "@/lib/ai/client";
import {
  generateProjectAiSummary,
  type ProjectOverviewPayload,
} from "@/lib/ai/project-summary";
import { generateAiSummary } from "@/lib/ai/summary";
import { createSupabaseServerClient } from "@/lib/db/client";
import {
  getExperimentDetail,
  getProjectAiContextData,
} from "@/lib/db/queries";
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
        "AI overview is disabled (AI_ENABLED=false). Researcher notes and manual workflows remain available.",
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
          : "Failed to generate AI overview. Previous overview preserved.",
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

export async function generateProjectSummary(input: {
  projectId: string;
}): Promise<{
  ok: boolean;
  overview?: ProjectOverviewPayload;
  model?: string;
  generatedAt?: string;
  error?: string;
}> {
  await requireSession();
  const parsed = z.object({ projectId: z.string().uuid() }).safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Invalid project ID" };
  }

  if (!isAiEnabled()) {
    return {
      ok: false,
      error:
        "AI overview is disabled (AI_ENABLED=false). Experiment summaries and manual workflows remain available.",
    };
  }

  const data = await getProjectAiContextData(parsed.data.projectId);
  if (!data.project) {
    return { ok: false, error: "Project not found." };
  }
  if (data.experiments.length === 0) {
    return {
      ok: false,
      error: "Add at least one experiment before generating a project AI overview.",
    };
  }

  try {
    const res = await generateProjectAiSummary({
      project: data.project,
      experiments: data.experiments,
      samples: data.samples,
      measurements: data.measurements,
      results: data.results,
      expectations: data.expectations,
      uploads: data.uploads,
      latestSummaryByExperiment: data.latestSummaryByExperiment,
      profiles: data.profiles,
    });
    return {
      ok: true,
      overview: res.payload,
      model: res.model,
      generatedAt: res.generatedAt,
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Failed to synthesize project AI overview.",
    };
  }
}
