import crypto from "node:crypto";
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

function getClients() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !anonKey || !serviceKey) {
    throw new Error("Missing Supabase env vars in .env.local");
  }
  const anon = createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const admin = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  return { url, anonKey, anon, admin };
}

async function signInAsEmail(
  url: string,
  anonKey: string,
  admin: SupabaseClient,
  email: string
): Promise<{ client: SupabaseClient; userId: string }> {
  const { data: linkData, error: linkErr } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email,
  });
  if (linkErr || !linkData.properties?.hashed_token) {
    throw linkErr ?? new Error(`Could not generate magiclink for ${email}`);
  }

  const client = createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: verifyData, error: verifyErr } = await client.auth.verifyOtp({
    token_hash: linkData.properties.hashed_token,
    type: "magiclink",
  });
  if (verifyErr || !verifyData.user) {
    throw verifyErr ?? new Error(`Could not verify magiclink for ${email}`);
  }

  return { client, userId: verifyData.user.id };
}

describe("Phase 2 live RLS, signup, and primary-result checks", () => {
  let cachedMember: { client: SupabaseClient; userId: string } | null = null;

  async function getMemberSession() {
    if (cachedMember) return cachedMember;
    const { url, anonKey, admin } = getClients();
    cachedMember = await signInAsEmail(
      url,
      anonKey,
      admin,
      "arjun.member@demo.lab.local"
    );
    return cachedMember;
  }

  it(
    "signed-in member can read seeded data but cannot change own role, edit measurements, or delete core rows",
    async () => {
      const { admin } = getClients();
      const { client: member, userId } = await getMemberSession();

      // 1. Can read seeded data
      const { data: projects, error: projErr } = await member
        .from("projects")
        .select("id, name")
        .eq("name", "Demo Fermentation Study");
      expect(projErr).toBeNull();
      expect(projects?.length).toBe(1);

      const { data: experiments, error: expErr } = await member
        .from("experiments")
        .select("id, code, name")
        .eq("code", "E001");
      expect(expErr).toBeNull();
      expect(experiments?.length).toBe(1);

      const { data: samples, error: sampErr } = await member
        .from("samples")
        .select("id, label")
        .eq("experiment_id", experiments![0].id);
      expect(sampErr).toBeNull();
      const labels = (samples ?? []).map((s) => s.label);
      expect(labels).toContain("4.1");
      expect(labels).toContain("4.10");

      const { data: measurements, error: measErr } = await member
        .from("measurements")
        .select("id, name, unit")
        .order("name");
      expect(measErr).toBeNull();
      expect((measurements ?? []).length).toBeGreaterThanOrEqual(3);

      // 2. Cannot change own role
      const { error: roleErr } = await member
        .from("profiles")
        .update({ role: "admin" })
        .eq("id", userId);
      expect(roleErr).not.toBeNull();

      const { data: profileAfter } = await admin
        .from("profiles")
        .select("role")
        .eq("id", userId)
        .single();
      expect(profileAfter?.role).toBe("member");

      // 3. Cannot create, update, or delete measurements
      const { error: measInsertErr } = await member
        .from("measurements")
        .insert({ name: `Blocked-${Date.now()}`, unit: "mg/L" });
      expect(measInsertErr).not.toBeNull();

      const firstMeas = measurements![0];
      const { data: measUpdated } = await member
        .from("measurements")
        .update({ due_hours: 999 })
        .eq("id", firstMeas.id)
        .select("id");
      expect(measUpdated ?? []).toEqual([]);

      const { data: measDeleted } = await member
        .from("measurements")
        .delete()
        .eq("id", firstMeas.id)
        .select("id");
      expect(measDeleted ?? []).toEqual([]);

      // 4. Cannot delete projects, experiments, samples, or results
      const { data: delProj } = await member
        .from("projects")
        .delete()
        .eq("id", projects![0].id)
        .select("id");
      expect(delProj ?? []).toEqual([]);

      const { data: delExp } = await member
        .from("experiments")
        .delete()
        .eq("id", experiments![0].id)
        .select("id");
      expect(delExp ?? []).toEqual([]);

      const { data: delSamp } = await member
        .from("samples")
        .delete()
        .eq("id", samples![0].id)
        .select("id");
      expect(delSamp ?? []).toEqual([]);
    },
    45000
  );

  it(
    "rejects anonymous public sign-up",
    async () => {
      const { anon } = getClients();
      const randomEmail = `uninvited.${crypto.randomBytes(6).toString("hex")}@example.com`;
      const randomPass = crypto.randomBytes(18).toString("base64url");

      const { data, error } = await anon.auth.signUp({
        email: randomEmail,
        password: randomPass,
      });

      expect(error).not.toBeNull();
      expect(data.session).toBeNull();
    },
    15000
  );

  it(
    "confirm_results and set_primary_result swap primary result atomically in one transaction",
    async () => {
      const { admin } = getClients();
      const { client: member } = await getMemberSession();

      const { data: exp } = await admin
        .from("experiments")
        .select("id")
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
        .eq("name", "OD600")
        .single();

      // Insert first primary result
      const { data: firstRows, error: err1 } = await member.rpc("confirm_results", {
        p_items: [
          {
            sample_id: sample!.id,
            measurement_id: meas!.id,
            raw_value: 0.42,
            dilution: 2,
            unit: "AU",
            is_primary: true,
          },
        ],
      });
      expect(err1).toBeNull();
      expect(firstRows).toHaveLength(1);
      expect(Number(firstRows[0].value)).toBeCloseTo(0.84);
      expect(firstRows[0].is_primary).toBe(true);

      // Insert second primary result for the same (sample, measurement)
      const { data: secondRows, error: err2 } = await member.rpc("confirm_results", {
        p_items: [
          {
            sample_id: sample!.id,
            measurement_id: meas!.id,
            raw_value: 0.5,
            dilution: 2,
            unit: "AU",
            is_primary: true,
          },
        ],
      });
      expect(err2).toBeNull();
      expect(secondRows).toHaveLength(1);
      expect(secondRows[0].is_primary).toBe(true);

      // First row must now be is_primary = false
      const { data: firstAfter } = await member
        .from("results")
        .select("is_primary")
        .eq("id", firstRows[0].id)
        .single();
      expect(firstAfter?.is_primary).toBe(false);

      // Swap primary back to first row atomically
      const { data: swapped, error: swapErr } = await member.rpc(
        "set_primary_result",
        { p_result_id: firstRows[0].id }
      );
      expect(swapErr).toBeNull();
      expect(swapped.is_primary).toBe(true);

      // Member still cannot delete results
      const { data: memberDel } = await member
        .from("results")
        .delete()
        .eq("id", firstRows[0].id)
        .select("id");
      expect(memberDel ?? []).toEqual([]);

      // Clean up test rows with admin client
      await admin
        .from("results")
        .delete()
        .in("id", [firstRows[0].id, secondRows[0].id]);
    },
    45000
  );
});
