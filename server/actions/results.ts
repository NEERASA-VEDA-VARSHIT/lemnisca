"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/db/client";
import { finalValue } from "@/lib/domain/dilution";
import { requireSession } from "./projects";

const resultItemSchema = z
  .object({
    sampleId: z.string().uuid(),
    measurementId: z.string().uuid(),
    rawValue: z.number().finite().nullable(),
    valueText: z.string().trim().max(120).nullable().optional(),
    dilution: z.number().positive().default(1),
    unit: z.string().trim().max(40).nullable().optional(),
    flagged: z.boolean().optional(),
    note: z.string().trim().max(300).nullable().optional(),
  })
  .refine(
    (item) => item.rawValue !== null || Boolean(item.valueText && item.valueText.length > 0),
    { message: "Provide a numeric value or text reading" }
  );

const confirmResultsSchema = z.object({
  experimentId: z.string().uuid(),
  items: z.array(resultItemSchema).min(1, "At least one result is required"),
});

export async function confirmResults(input: {
  experimentId: string;
  items: Array<{
    sampleId: string;
    measurementId: string;
    rawValue: number | null;
    valueText?: string | null;
    dilution?: number;
    unit?: string | null;
    flagged?: boolean;
    note?: string | null;
  }>;
}): Promise<{ ok: boolean; count?: number; error?: string }> {
  await requireSession();
  const parsed = confirmResultsSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid result input" };
  }

  const rpcItems = parsed.data.items.map((item) => ({
    sample_id: item.sampleId,
    measurement_id: item.measurementId,
    raw_value: item.rawValue,
    dilution: item.dilution,
    value: finalValue(item.rawValue, item.dilution),
    value_text: item.valueText ?? null,
    unit: item.unit ?? null,
    is_primary: true,
    flagged: item.flagged ?? false,
    extra: item.note ? { note: item.note } : {},
  }));

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("confirm_results", {
    p_items: rpcItems,
    p_upload_id: null,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath(`/experiments/${parsed.data.experimentId}`);
  revalidatePath(`/experiments/${parsed.data.experimentId}/upload`);
  return { ok: true, count: Array.isArray(data) ? data.length : rpcItems.length };
}

export async function setPrimaryResult(input: {
  experimentId: string;
  resultId: string;
}): Promise<{ ok: boolean; error?: string }> {
  await requireSession();
  const parsed = z
    .object({
      experimentId: z.string().uuid(),
      resultId: z.string().uuid(),
    })
    .safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: "Invalid result ID" };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("set_primary_result", {
    p_result_id: parsed.data.resultId,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath(`/experiments/${parsed.data.experimentId}`);
  return { ok: true };
}

export async function toggleFlagResult(input: {
  experimentId: string;
  resultId: string;
  flagged: boolean;
}): Promise<{ ok: boolean; error?: string }> {
  await requireSession();
  const parsed = z
    .object({
      experimentId: z.string().uuid(),
      resultId: z.string().uuid(),
      flagged: z.boolean(),
    })
    .safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: "Invalid flag update" };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("results")
    .update({ flagged: parsed.data.flagged })
    .eq("id", parsed.data.resultId);

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath(`/experiments/${parsed.data.experimentId}`);
  return { ok: true };
}
