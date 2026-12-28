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

async function getClients(): Promise<{
  member: SupabaseClient;
  admin: SupabaseClient;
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
      email: "priya.member@demo.lab.local",
    });
  if (linkErr || !linkData.properties?.hashed_token) {
    throw linkErr ?? new Error("Could not generate magiclink");
  }

  const member = createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  await member.auth.verifyOtp({
    token_hash: linkData.properties.hashed_token,
    type: "magiclink",
  });

  return { member, admin };
}

describe("Phase 5 live summaries stale triggers", () => {
  it(
    "marks summaries stale on result/expectation/human_summary changes but not when creating a new summary",
    async () => {
      const { member, admin } = await getClients();

      const { data: exp } = await admin
        .from("experiments")
        .select("id, human_summary")
        .eq("code", "E001")
        .single();
      const { data: sample } = await admin
        .from("samples")
        .select("id")
        .eq("experiment_id", exp!.id)
        .eq("label", "4.1")
        .single();
      const { data: meas } = await admin
        .from("measurements")
        .select("id")
        .eq("name", "pH")
        .single();

      const origHumanSummary = exp!.human_summary;
      let summaryId: string | null = null;
      let resultId: string | null = null;
      let expectationId: string | null = null;

      try {
        // 1. Insert new summary -> stale must stay false
        const { data: sumRow, error: sumErr } = await member
          .from("summaries")
          .insert({
            experiment_id: exp!.id,
            sentences: {
              executive_summary: "Synthetic test overview",
              statements: [],
              prompt_version: "overview-v1",
              counts: {
                samples: 3,
                confirmed_results: 0,
                uploads: 0,
                missing_gaps: 0,
                flagged_results: 0,
              },
            },
            model: "gemini-3.5-flash-lite",
            stale: false,
          })
          .select("id, stale")
          .single();
        expect(sumErr).toBeNull();
        expect(sumRow!.stale).toBe(false);
        summaryId = sumRow!.id;

        // 2. Confirm a result -> summary becomes stale = true
        const { data: resRows, error: resErr } = await member.rpc(
          "confirm_results",
          {
            p_items: [
              {
                sample_id: sample!.id,
                measurement_id: meas!.id,
                raw_value: 6.8,
                dilution: 1,
                unit: "pH",
                is_primary: true,
              },
            ],
          }
        );
        expect(resErr).toBeNull();
        resultId = resRows[0].id;

        const { data: afterResult } = await member
          .from("summaries")
          .select("stale")
          .eq("id", summaryId)
          .single();
        expect(afterResult?.stale).toBe(true);

        // Reset stale = false, then update expectation -> stale = true
        await admin
          .from("summaries")
          .update({ stale: false })
          .eq("id", summaryId);

        const { data: exRow, error: exErr } = await member.rpc(
          "set_expectation",
          {
            p_experiment_id: exp!.id,
            p_sample_id: sample!.id,
            p_measurement_id: meas!.id,
            p_needed: true,
            p_contact_id: null,
          }
        );
        expect(exErr).toBeNull();
        expectationId = exRow.id;

        const { data: afterExp } = await member
          .from("summaries")
          .select("stale")
          .eq("id", summaryId)
          .single();
        expect(afterExp?.stale).toBe(true);

        // Reset stale = false, then update human_summary -> stale = true
        await admin
          .from("summaries")
          .update({ stale: false })
          .eq("id", summaryId);

        const { error: humErr } = await member
          .from("experiments")
          .update({ human_summary: "Updated researcher notes" })
          .eq("id", exp!.id);
        expect(humErr).toBeNull();

        const { data: afterHum } = await member
          .from("summaries")
          .select("stale")
          .eq("id", summaryId)
          .single();
        expect(afterHum?.stale).toBe(true);
      } finally {
        await admin
          .from("experiments")
          .update({ human_summary: origHumanSummary })
          .eq("id", exp!.id);
        if (resultId) {
          await admin.from("results").delete().eq("id", resultId);
        }
        if (expectationId) {
          await admin.from("expectations").delete().eq("id", expectationId);
        }
        if (summaryId) {
          await admin.from("summaries").delete().eq("id", summaryId);
        }
        const ids = [exp!.id, resultId, expectationId].filter(
          (v): v is string => Boolean(v)
        );
        if (ids.length > 0) {
          await admin.from("audit_log").delete().in("record_id", ids);
        }
      }
    },
    25000
  );
});
