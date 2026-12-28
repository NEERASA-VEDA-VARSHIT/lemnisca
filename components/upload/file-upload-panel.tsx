"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MAX_UPLOAD_BYTES, validateUploadInput } from "@/lib/storage/storage";
import { finalizeUpload, initiateUpload } from "@/server/actions/uploads";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

async function computeBrowserSha256(file: File): Promise<string | null> {
  if (typeof crypto === "undefined" || !crypto.subtle) return null;
  const buf = await file.arrayBuffer();
  const hashBuf = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(hashBuf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function uploadToSignedUrlWithProgress(
  signedUrl: string,
  file: File,
  onProgress: (loaded: number, total: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", signedUrl, true);
    if (file.type) {
      xhr.setRequestHeader("Content-Type", file.type);
    }

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable) {
        onProgress(evt.loaded, evt.total);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(file.size, file.size);
        resolve();
      } else {
        reject(new Error(`Storage upload failed (HTTP ${xhr.status}).`));
      }
    };

    xhr.onerror = () => {
      reject(new Error("Network error while uploading file to storage."));
    };

    xhr.send(file);
  });
}

export function FileUploadPanel({ experimentId }: { experimentId: string }) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState<{ loaded: number; total: number } | null>(
    null
  );
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingFinalize, setPendingFinalize] = useState<{
    uploadId: string;
    sizeBytes: number;
  } | null>(null);
  const [completedUploadId, setCompletedUploadId] = useState<string | null>(null);

  async function runFinalize(uploadId: string, sizeBytes: number) {
    setError(null);
    const fin = await finalizeUpload({ uploadId, expectedSizeBytes: sizeBytes });
    if (!fin.ok) {
      setPendingFinalize({ uploadId, sizeBytes });
      setError(fin.error ?? "Upload stored, but finalization failed.");
      return;
    }

    if (fin.duplicateWarning) {
      setDuplicateWarning(
        "Duplicate content detected (SHA-256 matches an earlier file in this experiment). Original kept."
      );
    }
    setPendingFinalize(null);
    setCompletedUploadId(uploadId);
    setFile(null);
    router.refresh();
  }

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;

    setError(null);
    setDuplicateWarning(null);
    setCompletedUploadId(null);
    setPendingFinalize(null);

    const check = validateUploadInput({
      filename: file.name,
      mime: file.type,
      sizeBytes: file.size,
    });
    if (!check.ok) {
      setError(check.error);
      return;
    }

    setUploading(true);
    setProgress({ loaded: 0, total: file.size });

    try {
      const clientSha256 = await computeBrowserSha256(file);
      const init = await initiateUpload({
        experimentId,
        filename: file.name,
        mime: file.type || null,
        sizeBytes: file.size,
        clientSha256,
      });

      if (!init.ok || !init.uploadId || !init.signedUrl) {
        setError(init.error ?? "Failed to start upload.");
        return;
      }

      if (init.duplicateFilenames && init.duplicateFilenames.length > 0) {
        setDuplicateWarning(
          `Heads up: identical file content already uploaded as ${init.duplicateFilenames.join(", ")}. Proceeding without blocking.`
        );
      }

      await uploadToSignedUrlWithProgress(
        init.signedUrl,
        file,
        (loaded, total) => setProgress({ loaded, total })
      );

      await runFinalize(init.uploadId, file.size);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploading(false);
    }
  }

  const pct =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.loaded / progress.total) * 100))
      : 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Upload raw instrument or sheet file</CardTitle>
        <CardDescription>
          Max {(MAX_UPLOAD_BYTES / (1024 * 1024)).toFixed(0)} MB per file. Allowed: .csv, .tsv, .txt, .xlsx, .pdf, .arw, .png, .jpg. Originals are stored immutably before parsing.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form onSubmit={handleUpload} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="lab-file">Choose file</Label>
            <Input
              id="lab-file"
              type="file"
              accept=".csv,.tsv,.txt,.xlsx,.pdf,.arw,.png,.jpg,.jpeg"
              disabled={uploading}
              onChange={(e) => {
                const picked = e.target.files?.[0] ?? null;
                setFile(picked);
                setError(null);
                setDuplicateWarning(null);
                setCompletedUploadId(null);
                setProgress(null);
              }}
            />
          </div>

          {file ? (
            <p className="text-xs text-muted-foreground">
              Selected: <strong>{file.name}</strong> ({(file.size / 1024).toFixed(1)} KB)
            </p>
          ) : null}

          {progress ? (
            <div className="space-y-1">
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>Uploading to private Storage...</span>
                <span>
                  {pct}% ({progress.loaded.toLocaleString()} /{" "}
                  {progress.total.toLocaleString()} bytes)
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded bg-secondary">
                <div
                  className="h-full bg-primary transition-all"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={uploading || !file}>
              {uploading ? "Uploading..." : "Upload & inspect"}
            </Button>
            {pendingFinalize ? (
              <Button
                type="button"
                variant="outline"
                disabled={uploading}
                onClick={() =>
                  runFinalize(pendingFinalize.uploadId, pendingFinalize.sizeBytes)
                }
              >
                Retry finalization
              </Button>
            ) : null}
          </div>
        </form>

        {duplicateWarning ? (
          <p className="rounded border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
            {duplicateWarning}
          </p>
        ) : null}

        {error ? (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}

        {completedUploadId ? (
          <div className="flex items-center justify-between rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
            <span>Original stored and ready for review.</span>
            <Button asChild size="sm">
              <Link href={`/review/${completedUploadId}`}>Review &amp; confirm</Link>
            </Button>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
