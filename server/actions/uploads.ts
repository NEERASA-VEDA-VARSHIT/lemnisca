"use server";

import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
} from "@/lib/db/client";
import type { Experiment, Measurement, Sample, UploadRow } from "@/lib/db/types";
import { finalValue } from "@/lib/domain/dilution";
import {
  parseUploadToSuggestionPayload,
  type ColumnMapping,
} from "@/lib/parsers";
import {
  buildUploadStoragePath,
  MAX_UPLOAD_BYTES,
  validateUploadInput,
} from "@/lib/storage/storage";
import { sha256Hex, supabaseStorage } from "@/lib/storage/supabase";
import { requireSession } from "./projects";

const initiateUploadSchema = z.object({
  experimentId: z.string().uuid(),
  filename: z.string().min(1).max(200),
  mime: z.string().max(150).optional().nullable(),
  sizeBytes: z.number().int().positive().max(MAX_UPLOAD_BYTES),
  clientSha256: z.string().regex(/^[a-f0-9]{64}$/i).optional().nullable(),
});

export async function initiateUpload(input: {
  experimentId: string;
  filename: string;
  mime?: string | null;
  sizeBytes: number;
  clientSha256?: string | null;
}): Promise<{
  ok: boolean;
  uploadId?: string;
  path?: string;
  signedUrl?: string;
  token?: string;
  duplicateFilenames?: string[];
  error?: string;
}> {
  const session = await requireSession();
  const parsed = initiateUploadSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid upload request",
    };
  }

  const validation = validateUploadInput({
    filename: parsed.data.filename,
    mime: parsed.data.mime,
    sizeBytes: parsed.data.sizeBytes,
  });
  if (!validation.ok) {
    return { ok: false, error: validation.error };
  }

  // Verify user has access to the experiment via user-scoped client (RLS)
  const supabase = await createSupabaseServerClient();
  const { data: exp, error: expErr } = await supabase
    .from("experiments")
    .select("id")
    .eq("id", parsed.data.experimentId)
    .maybeSingle();

  if (expErr || !exp) {
    return { ok: false, error: "Experiment not found or inaccessible." };
  }

  let duplicateFilenames: string[] = [];
  if (parsed.data.clientSha256) {
    const { data: dups } = await supabase
      .from("uploads")
      .select("filename")
      .eq("experiment_id", parsed.data.experimentId)
      .eq("sha256", parsed.data.clientSha256.toLowerCase());
    duplicateFilenames = (dups ?? []).map((d) => d.filename);
  }

  const uploadId = crypto.randomUUID();
  const storagePath = buildUploadStoragePath(
    parsed.data.experimentId,
    uploadId,
    validation.safeFilename
  );

  // Create 'uploading' row with user-scoped client so auth.uid() & RLS are enforced
  const { error: insErr } = await supabase.from("uploads").insert({
    id: uploadId,
    experiment_id: parsed.data.experimentId,
    path: storagePath,
    filename: validation.safeFilename,
    mime: parsed.data.mime || null,
    sha256: null,
    size_bytes: null,
    uploader_id: session.userId,
    state: "uploading",
  });

  if (insErr) {
    return { ok: false, error: insErr.message };
  }

  try {
    const signed = await supabaseStorage.signedUpload(storagePath);
    revalidatePath(`/experiments/${parsed.data.experimentId}`);
    return {
      ok: true,
      uploadId,
      path: signed.path,
      signedUrl: signed.url,
      token: signed.token,
      duplicateFilenames,
    };
  } catch (err) {
    const admin = createSupabaseAdminClient();
    await admin
      .from("uploads")
      .update({
        state: "failed",
        error: err instanceof Error ? err.message : "Failed to issue upload URL",
      })
      .eq("id", uploadId);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to issue upload URL",
    };
  }
}

async function runParseAndSaveSuggestion(input: {
  upload: UploadRow;
  bytes: Uint8Array;
  requestedSheet?: string;
  mappingOverride?: ColumnMapping;
}) {
  const admin = createSupabaseAdminClient();

  const [expRes, sampRes, measRes] = await Promise.all([
    admin
      .from("experiments")
      .select("code, name, human_summary")
      .eq("id", input.upload.experiment_id)
      .single<Pick<Experiment, "code" | "name" | "human_summary">>(),
    admin
      .from("samples")
      .select("id, experiment_id, label, vessel, sampled_at, extra")
      .eq("experiment_id", input.upload.experiment_id)
      .returns<Sample[]>(),
    admin
      .from("measurements")
      .select("id, name, unit, aliases, contact_id, due_hours")
      .returns<Measurement[]>(),
  ]);

  if (expRes.error) throw expRes.error;
  if (sampRes.error) throw sampRes.error;
  if (measRes.error) throw measRes.error;

  const { payload, model, parseError } = await parseUploadToSuggestionPayload({
    filename: input.upload.filename,
    mime: input.upload.mime,
    bytes: input.bytes,
    experiment: expRes.data,
    samples: sampRes.data ?? [],
    measurements: measRes.data ?? [],
    requestedSheet: input.requestedSheet,
    mappingOverride: input.mappingOverride,
  });

  // Replace suggestion atomically via trusted service-role server operation
  await admin.from("suggestions").delete().eq("upload_id", input.upload.id);
  const { error: sugErr } = await admin.from("suggestions").insert({
    upload_id: input.upload.id,
    payload,
    model,
  });
  if (sugErr) throw sugErr;

  const { error: updErr } = await admin
    .from("uploads")
    .update({
      state: "needs_review",
      error: parseError,
    })
    .eq("id", input.upload.id);

  if (updErr) throw updErr;
  return { parseError };
}

export async function finalizeUpload(input: {
  uploadId: string;
  expectedSizeBytes?: number;
}): Promise<{
  ok: boolean;
  state?: UploadRow["state"];
  duplicateWarning?: boolean;
  error?: string;
}> {
  await requireSession();
  const parsed = z
    .object({
      uploadId: z.string().uuid(),
      expectedSizeBytes: z.number().int().positive().max(MAX_UPLOAD_BYTES).optional(),
    })
    .safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: "Invalid upload ID" };
  }

  // Verify user can read the upload via RLS before using service role
  const supabase = await createSupabaseServerClient();
  const { data: visibleUpload } = await supabase
    .from("uploads")
    .select("*")
    .eq("id", parsed.data.uploadId)
    .maybeSingle<UploadRow>();

  if (!visibleUpload) {
    return { ok: false, error: "Upload not found or inaccessible." };
  }

  // Idempotent return if already finalized or confirmed
  if (
    visibleUpload.state === "needs_review" ||
    visibleUpload.state === "confirmed" ||
    visibleUpload.state === "unsorted" ||
    visibleUpload.state === "stored"
  ) {
    return { ok: true, state: visibleUpload.state };
  }

  const admin = createSupabaseAdminClient();

  // Atomically claim 'uploading' or 'failed' row so concurrent requests cannot double-parse
  const { data: claimed } = await admin
    .from("uploads")
    .update({ state: "reading", error: null })
    .eq("id", parsed.data.uploadId)
    .in("state", ["uploading", "failed"])
    .select("*")
    .maybeSingle<UploadRow>();

  if (!claimed) {
    const { data: current } = await admin
      .from("uploads")
      .select("state")
      .eq("id", parsed.data.uploadId)
      .single<{ state: UploadRow["state"] }>();
    return { ok: true, state: current?.state ?? "reading" };
  }

  try {
    const bytes = await supabaseStorage.downloadBytes(claimed.path);
    if (bytes.length === 0 || bytes.length > MAX_UPLOAD_BYTES) {
      throw new Error("Uploaded file size is invalid or exceeds 5 MB.");
    }
    if (
      parsed.data.expectedSizeBytes !== undefined &&
      bytes.length !== parsed.data.expectedSizeBytes
    ) {
      throw new Error(
        `Uploaded size mismatch (expected ${parsed.data.expectedSizeBytes} bytes, got ${bytes.length} bytes).`
      );
    }

    const serverHash = sha256Hex(bytes);
    const { data: dups } = await admin
      .from("uploads")
      .select("id")
      .eq("experiment_id", claimed.experiment_id)
      .eq("sha256", serverHash)
      .neq("id", claimed.id)
      .limit(1);

    const updateStored: Record<string, unknown> = { state: "stored" };
    if (!claimed.sha256) updateStored.sha256 = serverHash;
    if (claimed.size_bytes === null) updateStored.size_bytes = bytes.length;

    const { data: storedRow, error: storeErr } = await admin
      .from("uploads")
      .update(updateStored)
      .eq("id", claimed.id)
      .select("*")
      .single<UploadRow>();

    if (storeErr) throw storeErr;

    await runParseAndSaveSuggestion({ upload: storedRow, bytes });

    revalidatePath(`/experiments/${claimed.experiment_id}`);
    revalidatePath(`/experiments/${claimed.experiment_id}/upload`);
    revalidatePath(`/review/${claimed.id}`);

    return {
      ok: true,
      state: "needs_review",
      duplicateWarning: (dups?.length ?? 0) > 0,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Upload finalization failed.";
    await admin
      .from("uploads")
      .update({ state: "failed", error: message })
      .eq("id", claimed.id);

    revalidatePath(`/experiments/${claimed.experiment_id}`);
    revalidatePath(`/review/${claimed.id}`);
    return { ok: false, state: "failed", error: message };
  }
}

export async function reparseUpload(input: {
  uploadId: string;
  requestedSheet?: string;
  mapping?: ColumnMapping;
}): Promise<{ ok: boolean; error?: string }> {
  await requireSession();
  const parsed = z
    .object({
      uploadId: z.string().uuid(),
      requestedSheet: z.string().max(120).optional(),
      mapping: z
        .object({
          sampleCol: z.number().int().min(0),
          measurementCol: z.number().int().min(0),
          valueCol: z.number().int().min(0),
          dilutionCol: z.number().int().min(0).nullable(),
          unitCol: z.number().int().min(0).nullable(),
          noteCol: z.number().int().min(0).nullable(),
        })
        .optional(),
    })
    .safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: "Invalid reparse parameters" };
  }

  const supabase = await createSupabaseServerClient();
  const { data: upload } = await supabase
    .from("uploads")
    .select("*")
    .eq("id", parsed.data.uploadId)
    .maybeSingle<UploadRow>();

  if (!upload) {
    return { ok: false, error: "Upload not found." };
  }
  if (upload.state === "confirmed") {
    return { ok: false, error: "Confirmed uploads cannot be re-parsed." };
  }

  const bytes = await supabaseStorage.downloadBytes(upload.path);
  await runParseAndSaveSuggestion({
    upload,
    bytes,
    requestedSheet: parsed.data.requestedSheet,
    mappingOverride: parsed.data.mapping,
  });

  revalidatePath(`/review/${upload.id}`);
  return { ok: true };
}

export async function retryAiExtraction(input: {
  uploadId: string;
}): Promise<{ ok: boolean; error?: string }> {
  await requireSession();
  const parsed = z.object({ uploadId: z.string().uuid() }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid upload ID" };

  const supabase = await createSupabaseServerClient();
  const { data: upload } = await supabase
    .from("uploads")
    .select("*")
    .eq("id", parsed.data.uploadId)
    .maybeSingle<UploadRow>();

  if (!upload) return { ok: false, error: "Upload not found." };
  if (upload.state === "confirmed") {
    return { ok: false, error: "Confirmed uploads cannot be re-extracted." };
  }

  const admin = createSupabaseAdminClient();
  const { data: claimed } = await admin
    .from("uploads")
    .update({ state: "reading", error: null })
    .eq("id", upload.id)
    .in("state", ["stored", "needs_review", "failed", "unsorted"])
    .select("*")
    .maybeSingle<UploadRow>();

  if (!claimed) {
    return { ok: false, error: "Extraction is already running or upload not ready." };
  }

  try {
    const bytes = await supabaseStorage.downloadBytes(claimed.path);
    const { parseError } = await runParseAndSaveSuggestion({ upload: claimed, bytes });
    revalidatePath(`/experiments/${claimed.experiment_id}`);
    revalidatePath(`/review/${claimed.id}`);
    return parseError ? { ok: false, error: parseError } : { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : "AI extraction retry failed.";
    await admin
      .from("uploads")
      .update({ state: "needs_review", error: message })
      .eq("id", claimed.id);
    revalidatePath(`/review/${claimed.id}`);
    return { ok: false, error: message };
  }
}

export async function markUploadUnsorted(input: {
  uploadId: string;
}): Promise<{ ok: boolean; error?: string }> {
  await requireSession();
  const parsed = z.object({ uploadId: z.string().uuid() }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid upload ID" };

  const supabase = await createSupabaseServerClient();
  const { data: upload } = await supabase
    .from("uploads")
    .select("id, experiment_id, state")
    .eq("id", parsed.data.uploadId)
    .maybeSingle<Pick<UploadRow, "id" | "experiment_id" | "state">>();

  if (!upload) return { ok: false, error: "Upload not found." };
  if (upload.state === "confirmed") {
    return { ok: false, error: "Already confirmed." };
  }

  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("uploads")
    .update({ state: "unsorted" })
    .eq("id", upload.id);

  if (error) return { ok: false, error: error.message };

  revalidatePath(`/experiments/${upload.experiment_id}`);
  revalidatePath(`/review/${upload.id}`);
  return { ok: true };
}

export async function confirmUploadFileOnly(input: {
  uploadId: string;
}): Promise<{ ok: boolean; error?: string }> {
  await requireSession();
  const parsed = z.object({ uploadId: z.string().uuid() }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid upload ID" };

  const supabase = await createSupabaseServerClient();
  const { data: upload } = await supabase
    .from("uploads")
    .select("id, experiment_id, state")
    .eq("id", parsed.data.uploadId)
    .maybeSingle<Pick<UploadRow, "id" | "experiment_id" | "state">>();

  if (!upload) return { ok: false, error: "Upload not found." };
  if (upload.state === "uploading") {
    return { ok: false, error: "Upload transfer has not finished yet." };
  }
  if (upload.state === "confirmed") {
    return { ok: true };
  }

  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("uploads")
    .update({ state: "confirmed", error: null })
    .eq("id", upload.id);

  if (error) return { ok: false, error: error.message };

  revalidatePath(`/experiments/${upload.experiment_id}`);
  revalidatePath(`/review/${upload.id}`);
  revalidatePath("/projects");
  revalidatePath("/");
  return { ok: true };
}

export async function getOriginalDownloadUrl(input: {
  uploadId: string;
}): Promise<{ ok: boolean; url?: string; error?: string }> {
  await requireSession();
  const parsed = z.object({ uploadId: z.string().uuid() }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid upload ID" };

  const supabase = await createSupabaseServerClient();
  const { data: upload } = await supabase
    .from("uploads")
    .select("path, filename")
    .eq("id", parsed.data.uploadId)
    .maybeSingle<{ path: string; filename: string }>();

  if (!upload) return { ok: false, error: "Upload not found." };

  const url = await supabaseStorage.signedRead(upload.path, 300, upload.filename);
  return { ok: true, url };
}

const confirmUploadSchema = z.object({
  uploadId: z.string().uuid(),
  experimentId: z.string().uuid(),
  items: z
    .array(
      z
        .object({
          sampleId: z.string().uuid(),
          measurementId: z.string().uuid(),
          rawValue: z.number().finite().nullable(),
          valueText: z.string().trim().max(120).nullable().optional(),
          dilution: z.number().positive().default(1),
          unit: z.string().trim().max(40).nullable().optional(),
          note: z.string().trim().max(300).nullable().optional(),
          sourceLocation: z.string().trim().max(120).optional(),
        })
        .refine(
          (i) => i.rawValue !== null || Boolean(i.valueText && i.valueText.length > 0),
          { message: "Every confirmed row must have a numeric or text value." }
        )
    )
    .min(1, "Select at least one valid row to confirm"),
});

export async function confirmUploadSuggestions(input: {
  uploadId: string;
  experimentId: string;
  items: Array<{
    sampleId: string;
    measurementId: string;
    rawValue: number | null;
    valueText?: string | null;
    dilution?: number;
    unit?: string | null;
    note?: string | null;
    sourceLocation?: string;
  }>;
}): Promise<{ ok: boolean; count?: number; error?: string }> {
  await requireSession();
  const parsed = confirmUploadSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid confirmation payload",
    };
  }

  const rpcItems = parsed.data.items.map((item) => ({
    sample_id: item.sampleId,
    measurement_id: item.measurementId,
    raw_value: item.rawValue,
    dilution: item.dilution,
    value: finalValue(item.rawValue, item.dilution),
    value_text: item.valueText ?? null,
    unit: item.unit ?? null,
    upload_id: parsed.data.uploadId,
    is_primary: true,
    flagged: false,
    extra: {
      ...(item.note ? { note: item.note } : {}),
      ...(item.sourceLocation ? { source_location: item.sourceLocation } : {}),
    },
  }));

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("confirm_results", {
    p_items: rpcItems,
    p_upload_id: parsed.data.uploadId,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath(`/experiments/${parsed.data.experimentId}`);
  revalidatePath(`/review/${parsed.data.uploadId}`);
  return { ok: true, count: Array.isArray(data) ? data.length : rpcItems.length };
}
