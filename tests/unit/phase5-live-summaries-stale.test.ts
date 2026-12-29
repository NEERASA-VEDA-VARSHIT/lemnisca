import { describe, expect, it } from "vitest";
import {
  getLiveTestDbConfig,
  signInLiveTestUser,
} from "../fixtures/live-db";

const liveDbReady = Boolean(getLiveTestDbConfig());

describe.skipIf(!liveDbReady)(
  "Phase 5 live summaries stale triggers (requires TEST_SUPABASE_*)",
  () => {
    it(
      "marks summaries stale on result/expectation/human_summary changes but not when creating a new summary",
      async () => {
        const { client: member, admin } = await signInLiveTestUser(
          "priya.member@demo.lab.local"
        );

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
