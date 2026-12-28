import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import type { Measurement, Sample } from "@/lib/db/types";
import { parsePastedResults } from "@/lib/parsers/paste";

function loadLocalEnv() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (fs.existsSync(envPath) && typeof process.loadEnvFile === "function") {
    process.loadEnvFile(envPath);
  }
}

loadLocalEnv();

describe("Phase 2 check: add a measurement as data with zero code changes", () => {
  it(
    "newly created measurement is immediately usable for paste parsing and confirm_results",
    async () => {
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
