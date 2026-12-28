import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { sha256Hex } from "@/lib/storage/supabase";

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

describe("Phase 4 live upload security, byte-for-byte download, idempotency, and audit", () => {
  it(
    "enforces upload/suggestion RLS, stores exact original bytes, audits uploads, and confirms idempotently",
    async () => {
      const { member, admin, memberId } = await getClients();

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

      // Verify bucket limit is 5 MB (5242880)
      const { data: bucket } = await admin.storage.getBucket("uploads");
      expect(bucket?.public).toBe(false);
      expect(bucket?.file_size_limit).toBe(5242880);

      const uploadId = crypto.randomUUID();
      const storagePath = `experiments/${exp!.id}/${uploadId}/phase4-test.csv`;
      const csvBytes = new TextEncoder().encode(
        "sample,measurement,value,dilution\n4.1,OD600,0.44,2\n"
      );
      const expectedHash = sha256Hex(csvBytes);

      let createdResultId: string | null = null;
      let createdSuggestionId: string | null = null;

      try {
        // 1. Member cannot insert upload directly in 'stored' or 'confirmed' state
        const { error: badStateErr } = await member.from("uploads").insert({
          id: crypto.randomUUID(),
          experiment_id: exp!.id,
          path: `experiments/${exp!.id}/fake/bad.csv`,
          filename: "bad.csv",
          uploader_id: memberId,
          state: "stored",
        });
        expect(badStateErr).not.toBeNull();

        // 2. Member cannot upload to Storage at an unauthorized path (no 'uploading' row)
        const { error: badStorageErr } = await member.storage
          .from("uploads")
          .upload(`experiments/${exp!.id}/unauthorized/nope.csv`, csvBytes, {
            contentType: "text/csv",
          });
        expect(badStorageErr).not.toBeNull();

        // 3. Member initiates 'uploading' row + uploads via signed URL
        const { error: initErr } = await member.from("uploads").insert({
          id: uploadId,
          experiment_id: exp!.id,
          path: storagePath,
          filename: "phase4-test.csv",
          mime: "text/csv",
          uploader_id: memberId,
          state: "uploading",
        });
        expect(initErr).toBeNull();

        // Member cannot directly update uploads.state or sha256
        const { data: memberUpd } = await member
          .from("uploads")
          .update({ state: "confirmed" })
          .eq("id", uploadId)
          .select("id");
        expect(memberUpd ?? []).toEqual([]);

        const { data: signed, error: signErr } = await admin.storage
          .from("uploads")
          .createSignedUploadUrl(storagePath, { upsert: false });
        expect(signErr).toBeNull();

        const putRes = await fetch(signed!.signedUrl, {
          method: "PUT",
          headers: { "Content-Type": "text/csv" },
          body: csvBytes,
        });
        expect(putRes.ok).toBe(true);

        // 4. Download original and verify byte-for-byte & SHA-256 parity
        const { data: dlBlob, error: dlErr } = await admin.storage
          .from("uploads")
          .download(storagePath);
        expect(dlErr).toBeNull();
        const dlBytes = new Uint8Array(await dlBlob!.arrayBuffer());
        expect(dlBytes.length).toBe(csvBytes.length);
        expect(sha256Hex(dlBytes)).toBe(expectedHash);

        // 5. Member cannot write suggestions directly
        const { error: badSugErr } = await member.from("suggestions").insert({
          upload_id: uploadId,
          payload: { items: [] },
        });
        expect(badSugErr).not.toBeNull();

        // Server finalizes hash, size, and suggestion
        const { error: finErr } = await admin
          .from("uploads")
          .update({
            state: "needs_review",
            sha256: expectedHash,
            size_bytes: dlBytes.length,
          })
          .eq("id", uploadId);
        expect(finErr).toBeNull();

        // Immutable sha256 cannot be overwritten once set (even by admin/server)
        const { error: immutHashErr } = await admin
          .from("uploads")
          .update({ sha256: "0".repeat(64) })
          .eq("id", uploadId);
        expect(immutHashErr).not.toBeNull();

        const { data: sugRow } = await admin
          .from("suggestions")
          .insert({ upload_id: uploadId, payload: { kind: "table", parser: "csv", items: [] } })
          .select("id")
          .single();
        createdSuggestionId = sugRow!.id;

        // 6. Confirm results via RPC + verify idempotency on duplicate confirm call
        const rpcPayload = [
          {
            sample_id: sample!.id,
            measurement_id: meas!.id,
            raw_value: 0.44,
            dilution: 2,
            unit: "AU",
            upload_id: uploadId,
            is_primary: true,
          },
        ];

        const { data: firstConfirm, error: confErr1 } = await member.rpc(
          "confirm_results",
          { p_items: rpcPayload, p_upload_id: uploadId }
        );
        expect(confErr1).toBeNull();
        expect(firstConfirm).toHaveLength(1);
        createdResultId = firstConfirm[0].id;

        const { data: secondConfirm, error: confErr2 } = await member.rpc(
          "confirm_results",
          { p_items: rpcPayload, p_upload_id: uploadId }
        );
        expect(confErr2).toBeNull();
        expect(secondConfirm).toHaveLength(1);
        expect(secondConfirm[0].id).toBe(createdResultId);

        // 7. Upload audit records exist
        const { data: uploadAudits } = await member
          .from("audit_log")
          .select("id, table_name, record_id")
          .eq("table_name", "uploads")
          .eq("record_id", uploadId);
        expect((uploadAudits ?? []).length).toBeGreaterThanOrEqual(2);
      } finally {
        if (createdResultId) {
          await admin.from("results").delete().eq("id", createdResultId);
        }
        if (createdSuggestionId) {
          await admin.from("suggestions").delete().eq("id", createdSuggestionId);
        }
        await admin.storage.from("uploads").remove([storagePath]);
        await admin.from("uploads").delete().eq("id", uploadId);
        const ids = [uploadId, createdResultId].filter(
          (v): v is string => Boolean(v)
        );
        if (ids.length > 0) {
          await admin.from("audit_log").delete().in("record_id", ids);
        }
      }
    },
    30000
  );
});
