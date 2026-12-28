import fs from "node:fs";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

function loadLocalEnv() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (fs.existsSync(envPath) && typeof process.loadEnvFile === "function") {
    process.loadEnvFile(envPath);
  }
}

loadLocalEnv();

async function getMemberAndAdmin(): Promise<{
  member: SupabaseClient;
  admin: SupabaseClient;
  memberId: string;
}> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !anonKey || !serviceKey) {
    throw new Error("Missing Supabase env vars in .env.local");
  }

  const admin = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: linkData, error: linkErr } =
    await admin.auth.admin.generateLink({
      type: "magiclink",
      email: "arjun.member@demo.lab.local",
    });
  if (linkErr || !linkData.properties?.hashed_token) {
    throw linkErr ?? new Error("Could not generate magiclink");
  }

  const member = createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: verifyData, error: verifyErr } = await member.auth.verifyOtp({
    token_hash: linkData.properties.hashed_token,
    type: "magiclink",
  });
  if (verifyErr || !verifyData.user) {
    throw verifyErr ?? new Error("Could not verify magiclink");
  }

  return { member, admin, memberId: verifyData.user.id };
}

describe("Phase 3 live audit triggers, expectations uniqueness, and audit immutability", () => {
  it(
    "creates audit records on result and expectation changes and blocks member audit tampering",
    async () => {
      const { member, admin, memberId } = await getMemberAndAdmin();

      const { data: exp } = await admin
        .from("experiments")
        .select("id")
        .eq("code", "E001")
        .single();
      const { data: sample } = await admin
        .from("samples")
        .select("id")
        .eq("experiment_id", exp!.id)
        .eq("label", "4.10")
        .single();
      const { data: meas } = await admin
        .from("measurements")
        .select("id")
        .eq("name", "Glucose")
        .single();

      let createdResultId: string | null = null;
      let createdExpectationId: string | null = null;
      const auditIdsToClean: number[] = [];

      try {
        // 1. Create and update a result -> verify audit_log rows created
        const { data: insertedRows, error: insErr } = await member.rpc(
          "confirm_results",
          {
            p_items: [
              {
                sample_id: sample!.id,
                measurement_id: meas!.id,
                raw_value: 14.5,
                dilution: 1,
                unit: "g/L",
                is_primary: true,
              },
            ],
          }
        );
        expect(insErr).toBeNull();
        createdResultId = insertedRows[0].id;

        const { error: flagErr } = await member
          .from("results")
          .update({ flagged: true })
          .eq("id", createdResultId);
        expect(flagErr).toBeNull();

        const { data: resultAudits, error: resAuditErr } = await member
          .from("audit_log")
          .select("id, table_name, record_id, old, new, user_id")
          .eq("table_name", "results")
          .eq("record_id", createdResultId)
          .order("id", { ascending: true });
        expect(resAuditErr).toBeNull();
        expect(resultAudits?.length).toBeGreaterThanOrEqual(2);
        expect(resultAudits![0].old).toBeNull();
        expect(resultAudits![0].user_id).toBe(memberId);
        expect(resultAudits![1].old?.flagged).toBe(false);
        expect(resultAudits![1].new?.flagged).toBe(true);
        for (const a of resultAudits ?? []) auditIdsToClean.push(a.id);

        // 2. Upsert experiment-level expectation twice via set_expectation -> same row, audit created
        const { data: exp1, error: exErr1 } = await member.rpc(
          "set_expectation",
          {
            p_experiment_id: exp!.id,
            p_sample_id: null,
            p_measurement_id: meas!.id,
            p_needed: true,
            p_contact_id: memberId,
          }
        );
        expect(exErr1).toBeNull();
        createdExpectationId = exp1.id;

        const { data: exp2, error: exErr2 } = await member.rpc(
          "set_expectation",
          {
            p_experiment_id: exp!.id,
            p_sample_id: null,
            p_measurement_id: meas!.id,
            p_needed: false,
            p_contact_id: null,
          }
        );
        expect(exErr2).toBeNull();
        expect(exp2.id).toBe(createdExpectationId);

        const { data: expAudits, error: expAuditErr } = await member
          .from("audit_log")
          .select("id, table_name, record_id, old, new, user_id")
          .eq("table_name", "expectations")
          .eq("record_id", createdExpectationId)
          .order("id", { ascending: true });
        expect(expAuditErr).toBeNull();
        expect(expAudits?.length).toBeGreaterThanOrEqual(2);
        expect(expAudits![1].old?.needed).toBe(true);
        expect(expAudits![1].new?.needed).toBe(false);
        for (const a of expAudits ?? []) auditIdsToClean.push(a.id);

        // 3. Member cannot insert, update, or delete audit_log directly
        const { error: auditInsErr } = await member.from("audit_log").insert({
          table_name: "results",
          record_id: createdResultId,
          new: { fake: true },
        });
        expect(auditInsErr).not.toBeNull();

        const { data: auditUpd } = await member
          .from("audit_log")
          .update({ table_name: "tampered" })
          .eq("id", resultAudits![0].id)
          .select("id");
        expect(auditUpd ?? []).toEqual([]);

        const { data: auditDel } = await member
          .from("audit_log")
          .delete()
          .eq("id", resultAudits![0].id)
          .select("id");
        expect(auditDel ?? []).toEqual([]);
      } finally {
        if (createdResultId) {
          await admin.from("results").delete().eq("id", createdResultId);
        }
        if (createdExpectationId) {
          await admin
            .from("expectations")
            .delete()
            .eq("id", createdExpectationId);
        }
        // Clean up audit rows generated by this test (including delete triggers)
        const cleanupIds = [createdResultId, createdExpectationId].filter(
          (id): id is string => Boolean(id)
        );
        if (cleanupIds.length > 0) {
          await admin.from("audit_log").delete().in("record_id", cleanupIds);
        }
        if (auditIdsToClean.length > 0) {
          await admin.from("audit_log").delete().in("id", auditIdsToClean);
        }
      }
    },
    25000
  );
});
