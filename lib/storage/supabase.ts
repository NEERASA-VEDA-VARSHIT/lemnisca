import crypto from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/db/client";
import type { StorageProvider } from "./storage";

export const UPLOADS_BUCKET = "uploads";

export function sha256Hex(bytes: Uint8Array): string {
  return crypto.createHash("sha256").update(bytes).digest("hex");
}

export const supabaseStorage: StorageProvider = {
  async signedUpload(path: string) {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.storage
      .from(UPLOADS_BUCKET)
      .createSignedUploadUrl(path, { upsert: false });

    if (error || !data) {
      throw new Error(error?.message ?? "Could not create signed upload URL.");
    }

    return {
      url: data.signedUrl,
      token: data.token,
      path: data.path,
    };
  },

  async signedRead(
    path: string,
    expiresInSeconds = 300,
    downloadFilename?: string
  ) {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.storage
      .from(UPLOADS_BUCKET)
      .createSignedUrl(path, expiresInSeconds, {
        download: downloadFilename ?? true,
      });

    if (error || !data?.signedUrl) {
      throw new Error(error?.message ?? "Could not create signed download URL.");
    }

    return data.signedUrl;
  },

  async downloadBytes(path: string) {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.storage
      .from(UPLOADS_BUCKET)
      .download(path);

    if (error || !data) {
      throw new Error(error?.message ?? "Could not download file from storage.");
    }

    const arrayBuffer = await data.arrayBuffer();
    return new Uint8Array(arrayBuffer);
  },
};
