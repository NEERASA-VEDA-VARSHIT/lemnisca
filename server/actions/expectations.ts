"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/db/client";
import { requireSession } from "./projects";

const setExpectationSchema = z.object({
  experimentId: z.string().uuid(),
  sampleId: z.string().uuid().nullable().optional(),
  measurementId: z.string().uuid(),
  needed: z.boolean(),
  contactId: z.string().uuid().nullable().optional().or(z.literal("")),
});

export async function setExpectation(input: {
  experimentId: string;
  sampleId?: string | null;
  measurementId: string;
  needed: boolean;
  contactId?: string | null;
}): Promise<{ ok: boolean; error?: string }> {
  await requireSession();
  const parsed = setExpectationSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid expectation input",
    };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("set_expectation", {
    p_experiment_id: parsed.data.experimentId,
    p_sample_id: parsed.data.sampleId || null,
    p_measurement_id: parsed.data.measurementId,
    p_needed: parsed.data.needed,
    p_contact_id: parsed.data.contactId || null,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath(`/experiments/${parsed.data.experimentId}`);
  return { ok: true };
}

export async function deleteExpectation(input: {
  experimentId: string;
  expectationId: string;
}): Promise<{ ok: boolean; error?: string }> {
  await requireSession();
  const parsed = z
    .object({
      experimentId: z.string().uuid(),
      expectationId: z.string().uuid(),
    })
    .safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: "Invalid expectation ID" };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("expectations")
    .delete()
    .eq("id", parsed.data.expectationId)
    .eq("experiment_id", parsed.data.experimentId);

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath(`/experiments/${parsed.data.experimentId}`);
  return { ok: true };
}
