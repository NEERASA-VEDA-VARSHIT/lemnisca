"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/db/client";
import { parseIstToUtcIso } from "@/lib/domain/time";
import { requireSession } from "./projects";

const createExperimentSchema = z.object({
  projectId: z.string().uuid(),
  name: z.string().trim().min(1, "Experiment name is required").max(150),
  code: z.string().trim().max(32).optional(),
  ownerId: z.string().uuid().optional().or(z.literal("")),
  humanSummary: z.string().trim().max(2000).optional(),
});

export async function createExperiment(input: {
  projectId: string;
  name: string;
  code?: string;
  ownerId?: string;
  humanSummary?: string;
}): Promise<{ ok: boolean; id?: string; error?: string }> {
  const session = await requireSession();
  const parsed = createExperimentSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  }

  const supabase = await createSupabaseServerClient();
  const payload: Record<string, unknown> = {
    project_id: parsed.data.projectId,
    name: parsed.data.name,
    owner_id: parsed.data.ownerId || session.userId,
    human_summary: parsed.data.humanSummary || null,
  };
  if (parsed.data.code) {
    payload.code = parsed.data.code;
  }

  const { data, error } = await supabase
    .from("experiments")
    .insert(payload)
    .select("id")
    .single();

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/");
  revalidatePath(`/projects/${parsed.data.projectId}`);
  return { ok: true, id: data.id };
}

const sampleInputSchema = z.object({
  label: z.string().trim().min(1, "Sample label is required").max(80),
  vessel: z.string().trim().max(80).optional().nullable(),
  sampledAtIst: z.string().trim().optional().nullable(),
  extra: z.record(z.unknown()).optional(),
});

const upsertSamplesSchema = z.object({
  experimentId: z.string().uuid(),
  samples: z.array(sampleInputSchema).min(1, "Provide at least one sample"),
});

export async function upsertSamples(input: {
  experimentId: string;
  samples: Array<{
    label: string;
    vessel?: string | null;
    sampledAtIst?: string | null;
    extra?: Record<string, unknown>;
  }>;
}): Promise<{ ok: boolean; count?: number; error?: string }> {
  await requireSession();
  const parsed = upsertSamplesSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid sample data" };
  }

  const rows = [];
  for (const s of parsed.data.samples) {
    let sampledAtUtc: string | null = null;
    if (s.sampledAtIst && s.sampledAtIst.trim().length > 0) {
      sampledAtUtc = parseIstToUtcIso(s.sampledAtIst);
      if (!sampledAtUtc) {
        return {
          ok: false,
          error: `Invalid sampled time for "${s.label}": "${s.sampledAtIst}"`,
        };
      }
    }

    rows.push({
      experiment_id: parsed.data.experimentId,
      label: s.label,
      vessel: s.vessel?.trim() || null,
      sampled_at: sampledAtUtc,
      extra: s.extra ?? {},
    });
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("samples")
    .upsert(rows, { onConflict: "experiment_id,label" });

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath(`/experiments/${parsed.data.experimentId}`);
  revalidatePath(`/experiments/${parsed.data.experimentId}/upload`);
  return { ok: true, count: rows.length };
}
