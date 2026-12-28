"use server";

import { createSupabaseServerClient } from "@/lib/db/client";
import type { AuditLogRow } from "@/lib/db/types";
import { requireSession } from "./projects";

export async function getExperimentAuditHistory(input: {
  experimentId: string;
  sampleIds: string[];
  resultIds: string[];
  expectationIds: string[];
}): Promise<AuditLogRow[]> {
  await requireSession();
  const supabase = await createSupabaseServerClient();

  const relevantIds = new Set<string>([
    input.experimentId,
    ...input.sampleIds,
    ...input.resultIds,
    ...input.expectationIds,
  ]);

  const { data, error } = await supabase
    .from("audit_log")
    .select("id, table_name, record_id, old, new, user_id, at")
    .order("at", { ascending: false })
    .limit(150);

  if (error) throw error;

  const rows = (data ?? []) as AuditLogRow[];
  return rows.filter((row) => {
    if (row.record_id && relevantIds.has(row.record_id)) return true;
    const oldExp = row.old?.experiment_id;
    const newExp = row.new?.experiment_id;
    if (oldExp === input.experimentId || newExp === input.experimentId) return true;
    const oldSamp = row.old?.sample_id;
    const newSamp = row.new?.sample_id;
    if (
      (typeof oldSamp === "string" && input.sampleIds.includes(oldSamp)) ||
      (typeof newSamp === "string" && input.sampleIds.includes(newSamp))
    ) {
      return true;
    }
    return false;
  });
}
