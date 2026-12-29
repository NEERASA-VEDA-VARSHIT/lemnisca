import { describe, expect, it } from "vitest";
import {
  getLiveTestDbConfig,
  signInLiveTestUser,
} from "../fixtures/live-db";
import type { Measurement, Sample } from "@/lib/db/types";
import { parsePastedResults } from "@/lib/parsers/paste";

const liveDbReady = Boolean(getLiveTestDbConfig());

describe.skipIf(!liveDbReady)(
  "Phase 2 check: add a measurement as data with zero code changes (requires TEST_SUPABASE_*)",
  () => {
    it(
      "newly created measurement is immediately usable for paste parsing and confirm_results",
      async () => {
        const { client: member, admin } = await signInLiveTestUser(
          "priya.member@demo.lab.local"
        );

      // 1. Add a brand-new measurement row directly in DB (no code change)
      const measName = `Acetate-${Date.now()}`;
      const { data: createdMeas, error: measErr } = await admin
        .from("measurements")
        .insert({
          name: measName,
          unit: "g/L",
          aliases: ["Acetic acid"],
          due_hours: 24,
        })
        .select("*")
        .single<Measurement>();
      expect(measErr).toBeNull();

      let insertedResultId: string | null = null;
      try {
        // 2. Member loads measurements dynamically and parses pasted value using alias
        const { data: allMeas } = await member
          .from("measurements")
          .select("*")
          .eq("id", createdMeas!.id);
        expect(allMeas).toHaveLength(1);

        const { data: exp } = await member
          .from("experiments")
          .select("id")
          .eq("code", "E001")
          .single();
        const { data: samples } = await member
          .from("samples")
          .select("id, label")
          .eq("experiment_id", exp!.id)
          .returns<Pick<Sample, "id" | "label">[]>();

        const parsed = parsePastedResults(
          "4.1\tAcetic acid\t2.5\t2",
          samples ?? [],
          allMeas as Measurement[]
        );
        expect(parsed[0].error).toBeNull();
        expect(parsed[0].measurementId).toBe(createdMeas!.id);
        expect(parsed[0].computedValue).toBeCloseTo(5.0);

        const { data: saved, error: saveErr } = await member.rpc(
          "confirm_results",
          {
            p_items: [
              {
                sample_id: parsed[0].sampleId,
                measurement_id: parsed[0].measurementId,
                raw_value: parsed[0].rawValue,
                dilution: parsed[0].dilution,
                unit: parsed[0].unit,
                is_primary: true,
              },
            ],
          }
        );
        expect(saveErr).toBeNull();
        expect(saved).toHaveLength(1);
        expect(Number(saved[0].value)).toBeCloseTo(5.0);
        insertedResultId = saved[0].id;
      } finally {
        if (insertedResultId) {
          await admin.from("results").delete().eq("id", insertedResultId);
        }
        if (createdMeas?.id) {
          await admin.from("measurements").delete().eq("id", createdMeas.id);
        }
      }
    },
    20000
  );
});
