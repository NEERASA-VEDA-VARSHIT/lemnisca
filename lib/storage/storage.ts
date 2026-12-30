export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB (Supabase Free limit safety)

export const ALLOWED_EXTENSIONS = [
  ".csv",
  ".tsv",
  ".txt",
  ".xlsx",
  ".pdf",
  ".arw",
  ".png",
  ".jpg",
  ".jpeg",
] as const;

export const ALLOWED_MIME_PREFIXES_OR_TYPES = new Set([
  "text/csv",
  "text/tab-separated-values",
  "text/plain",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel",
  "application/pdf",
  "image/png",
  "image/jpeg",
  "application/octet-stream",
  "",
]);

// Browsers on Windows/macOS often map .arw (and .tsv/.csv) using OS MIME aliases such as image/arw
const EXTENSION_ALLOWED_MIME_TYPES: Record<string, Set<string>> = {
  ".arw": new Set(["image/arw", "image/x-sony-arw"]),
  ".csv": new Set(["application/csv"]),
  ".tsv": new Set(["text/tsv"]),
};

export interface StorageProvider {
  signedUpload(path: string): Promise<{ url: string; token: string; path: string }>;
  signedRead(
    path: string,
    expiresInSeconds?: number,
    downloadFilename?: string
  ): Promise<string>;
  downloadBytes(path: string): Promise<Uint8Array>;
}

export function getExtension(filename: string): string {
  const idx = filename.lastIndexOf(".");
  return idx >= 0 ? filename.slice(idx).toLowerCase() : "";
}

export function sanitizeFilename(filename: string): string {
  const base = filename.replace(/\\/g, "/").split("/").pop() ?? "";
  const cleaned = base
    .replace(/[\x00-\x1f\x7f]/g, "")
    .replace(/[^a-zA-Z0-9._ -]/g, "_")
    .replace(/^\.+/, "")
    .trim();

  if (!cleaned || cleaned === "." || cleaned === "..") {
    return "upload.bin";
  }
  return cleaned.slice(0, 140);
}

export function validateUploadInput(input: {
  filename: string;
  mime?: string | null;
  sizeBytes: number;
}): { ok: true; safeFilename: string; extension: string } | { ok: false; error: string } {
  if (!Number.isFinite(input.sizeBytes) || input.sizeBytes <= 0) {
    return { ok: false, error: "File cannot be empty." };
  }
  if (input.sizeBytes > MAX_UPLOAD_BYTES) {
    return {
      ok: false,
      error: `File exceeds the 5 MB limit (${(input.sizeBytes / (1024 * 1024)).toFixed(2)} MB).`,
    };
  }

  const rawName = input.filename.trim();
  if (!rawName || rawName.includes("..") || rawName.includes("/") || rawName.includes("\\")) {
    return { ok: false, error: "Invalid filename." };
  }

  const ext = getExtension(rawName);
  if (!ALLOWED_EXTENSIONS.includes(ext as (typeof ALLOWED_EXTENSIONS)[number])) {
    return {
      ok: false,
      error: `Unsupported file type "${ext || "unknown"}". Allowed: ${ALLOWED_EXTENSIONS.join(", ")}.`,
    };
  }

  const mime = (input.mime ?? "").trim().toLowerCase();
  const extAllowed = EXTENSION_ALLOWED_MIME_TYPES[ext]?.has(mime) ?? false;
  if (mime && !ALLOWED_MIME_PREFIXES_OR_TYPES.has(mime) && !extAllowed) {
    return { ok: false, error: `Unsupported MIME type "${mime}".` };
  }

  return {
    ok: true,
    safeFilename: sanitizeFilename(rawName),
    extension: ext,
  };
}

export function buildUploadStoragePath(
  experimentId: string,
  uploadId: string,
  safeFilename: string
): string {
  return `experiments/${experimentId}/${uploadId}/${safeFilename}`;
}
