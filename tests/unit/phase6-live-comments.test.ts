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

async function signInUser(email: string): Promise<{
  client: SupabaseClient;
  admin: SupabaseClient;
  userId: string;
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

  return { client, admin, userId: verifyData.user.id };
}

describe("Phase 6 live comments RLS, audit trigger, and stale summary trigger", () => {
  it(
    "allows authenticated comments, blocks spoofing/deleting other members' comments, audits, and marks summaries stale",
    async () => {
      const { client: arjun, admin, userId: arjunId } = await signInUser(
        "arjun.member@demo.lab.local"
      );
      const { client: priya, userId: priyaId } = await signInUser(
        "priya.member@demo.lab.local"
      );

      const { data: exp } = await admin
        .from("experiments")
        .select("id")
        .eq("code", "E001")
        .single();

      let commentId: string | null = null;
      let summaryId: string | null = null;

      try {
        // Seed a fresh non-stale summary
        const { data: sumRow } = await arjun
          .from("summaries")
          .insert({
            experiment_id: exp!.id,
            sentences: {
              executive_summary: "Synthetic test",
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
          .select("id")
          .single();
        summaryId = sumRow!.id;

        // 1. Arjun cannot spoof Priya as author_id
        const { error: spoofErr } = await arjun.from("comments").insert({
          experiment_id: exp!.id,
          author_id: priyaId,
          body: "Spoofed comment",
        });
        expect(spoofErr).not.toBeNull();

        // 2. Arjun posts a valid comment -> creates audit_log & marks summary stale
        const { data: created, error: insErr } = await arjun
          .from("comments")
          .insert({
            experiment_id: exp!.id,
            author_id: arjunId,
            body: "Synthetic check on Flask-A OD600",
          })
          .select("id, body")
          .single();
        expect(insErr).toBeNull();
        commentId = created!.id;

        const { data: sumAfter } = await arjun
          .from("summaries")
          .select("stale")
          .eq("id", summaryId)
          .single();
        expect(sumAfter?.stale).toBe(true);

        const { data: audits } = await arjun
          .from("audit_log")
          .select("id, table_name, record_id")
          .eq("table_name", "comments")
          .eq("record_id", commentId);
        expect((audits ?? []).length).toBeGreaterThanOrEqual(1);

        // 3. Priya cannot update or delete Arjun's comment
        const { data: priyaUpd } = await priya
          .from("comments")
          .update({ body: "Tampered" })
          .eq("id", commentId)
          .select("id");
        expect(priyaUpd ?? []).toEqual([]);

        const { data: priyaDel } = await priya
          .from("comments")
          .delete()
          .eq("id", commentId)
          .select("id");
        expect(priyaDel ?? []).toEqual([]);
      } finally {
        if (commentId) {
          await admin.from("comments").delete().eq("id", commentId);
          await admin.from("audit_log").delete().eq("record_id", commentId);
        }
        if (summaryId) {
          await admin.from("summaries").delete().eq("id", summaryId);
        }
      }
    },
    35000
  );
});
