"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/db/client";
import {
  canChangeMeasurementUnit,
  normalizeMeasurementUnit,
} from "@/lib/domain/measurement-edit";
import { requireSession } from "./projects";

export async function requireAdmin() {
  const session = await requireSession();
  if (session.profile?.role !== "admin") {
    throw new Error("Forbidden: admin role required.");
  }
  return session;
}

const measurementSchema = z.object({
  name: z.string().trim().min(1, "Measurement name is required").max(80),
  unit: z.string().trim().max(40).optional(),
  aliasesText: z.string().trim().max(300).optional(),
  contactId: z.string().uuid().optional().or(z.literal("")),
  dueHours: z.coerce.number().int().min(1).max(720).default(24),
});

function parseAliases(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export async function createMeasurement(input: {
  name: string;
  unit?: string;
  aliasesText?: string;
  contactId?: string;
  dueHours?: number;
}): Promise<{ ok: boolean; error?: string }> {
  await requireAdmin();
  const parsed = measurementSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid measurement" };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("measurements").insert({
    name: parsed.data.name,
    unit: normalizeMeasurementUnit(parsed.data.unit),
    aliases: parseAliases(parsed.data.aliasesText),
    contact_id: parsed.data.contactId || null,
    due_hours: parsed.data.dueHours,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/admin");
  return { ok: true };
}

export async function updateMeasurement(input: {
  id: string;
  unit?: string;
  aliasesText?: string;
  contactId?: string;
  dueHours?: number;
}): Promise<{ ok: boolean; error?: string }> {
  await requireAdmin();
  const parsed = measurementSchema
    .omit({ name: true })
    .extend({ id: z.string().uuid() })
    .safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  }

  const supabase = await createSupabaseServerClient();

  const { data: currentMeas, error: readErr } = await supabase
    .from("measurements")
    .select("id, unit")
    .eq("id", parsed.data.id)
    .maybeSingle<{ id: string; unit: string | null }>();

  if (readErr) {
    return { ok: false, error: readErr.message };
  }
  if (!currentMeas) {
    return { ok: false, error: "Measurement not found." };
  }

  const { count: existingResultCount, error: countErr } = await supabase
    .from("results")
    .select("id", { count: "exact", head: true })
    .eq("measurement_id", parsed.data.id);

  if (countErr) {
    return { ok: false, error: countErr.message };
  }

  const unitCheck = canChangeMeasurementUnit({
    currentUnit: currentMeas.unit,
    nextUnit: parsed.data.unit,
    existingResultCount: existingResultCount ?? 0,
  });

  if (!unitCheck.ok) {
    return { ok: false, error: unitCheck.error };
  }

  const { error } = await supabase
    .from("measurements")
    .update({
      unit: normalizeMeasurementUnit(parsed.data.unit),
      aliases: parseAliases(parsed.data.aliasesText),
      contact_id: parsed.data.contactId || null,
      due_hours: parsed.data.dueHours,
    })
    .eq("id", parsed.data.id);

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/admin");
  return { ok: true };
}

export async function updateMemberRole(input: {
  profileId: string;
  role: "admin" | "member";
}): Promise<{ ok: boolean; error?: string }> {
  await requireAdmin();
  const parsed = z
    .object({
      profileId: z.string().uuid(),
      role: z.enum(["admin", "member"]),
    })
    .safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Invalid role update" };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("profiles")
    .update({ role: parsed.data.role })
    .eq("id", parsed.data.profileId);

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/admin");
  return { ok: true };
}
