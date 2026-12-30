"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  Download,
  ExternalLink,
  FolderOpen,
  RefreshCw,
  Upload,
} from "lucide-react";
import type { Profile, UploadRow, UploadState } from "@/lib/db/types";
import { formatIst } from "@/lib/domain/time";
import {
  confirmUploadFileOnly,
  finalizeUpload,
  getOriginalDownloadUrl,
} from "@/server/actions/uploads";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

function stateBadgeVariant(
  state: UploadState
): "success" | "warning" | "danger" | "info" | "neutral" {
  if (state === "confirmed") return "success";
  if (state === "needs_review") return "warning";
  if (state === "failed") return "danger";
  if (state === "uploading" || state === "stored" || state === "reading") {
    return "info";
  }
  return "neutral";
}

function fileTypeLabel(filename: string, mime: string | null): string {
  const parts = filename.split(".");
  if (parts.length > 1) {
    return parts[parts.length - 1].toUpperCase();
  }
  if (mime) {
    const sub = mime.split("/")[1];
    if (sub) return sub.toUpperCase();
  }
  return "FILE";
}

export function UploadList({
  experimentId,
  uploads,
  profiles = [],
}: {
  experimentId?: string;
  uploads: UploadRow[];
  profiles?: Profile[];
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const profileMap = new Map(profiles.map((p) => [p.id, p.name]));

  const hashCounts = new Map<string, number>();
  for (const u of uploads) {
    if (u.sha256) {
      hashCounts.set(u.sha256, (hashCounts.get(u.sha256) ?? 0) + 1);
    }
  }

  const confirmedCount = uploads.filter((u) => u.state === "confirmed").length;
  const attentionCount = uploads.filter(
    (u) =>
      u.state === "needs_review" ||
      u.state === "failed" ||
      u.state === "unsorted"
  ).length;

  async function handleDownload(uploadId: string) {
    setError(null);
    setBusyId(uploadId);
    try {
      const res = await getOriginalDownloadUrl({ uploadId });
      if (!res.ok || !res.url) {
        setError(res.error ?? "Failed to create download URL");
        return;
      }
      window.open(res.url, "_blank", "noopener,noreferrer");
    } finally {
      setBusyId(null);
    }
  }

  async function handleRetry(uploadId: string) {
    setError(null);
    setBusyId(uploadId);
    try {
      const res = await finalizeUpload({ uploadId });
      if (!res.ok) {
        setError(res.error ?? "Retry failed");
      }
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmFile(uploadId: string) {
    setError(null);
    setBusyId(uploadId);
    try {
      const res = await confirmUploadFileOnly({ uploadId });
      if (!res.ok) {
        setError(res.error ?? "Failed to confirm file");
      }
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Card id="experiment-files">
      <CardHeader className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle>Files &amp; uploads ({uploads.length})</CardTitle>
              {confirmedCount > 0 ? (
                <Badge variant="success" className="font-scientific">
                  {confirmedCount} confirmed
                </Badge>
              ) : null}
              {attentionCount > 0 ? (
                <Badge variant="warning" className="font-scientific">
                  {attentionCount} needing review
                </Badge>
              ) : null}
            </div>
            <CardDescription>
              Original files are stored immutably in private storage. Parsed suggestions stay separate until reviewed and confirmed.
            </CardDescription>
          </div>

          {experimentId ? (
            <Button asChild size="sm">
              <Link href={`/experiments/${experimentId}/upload`}>
                <Upload className="h-4 w-4" />
                <span>Upload file</span>
              </Link>
            </Button>
          ) : null}
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        {error ? (
          <p
            className="rounded-md border border-[var(--status-missing-border)] bg-[var(--status-missing-bg)] px-3 py-2 text-sm text-[var(--status-missing-fg)]"
            role="alert"
          >
            {error}
          </p>
        ) : null}

        {uploads.length === 0 ? (
          <EmptyState
            icon={<FolderOpen className="h-5 w-5" />}
            title="No files uploaded yet"
            description="Upload CSV, XLSX, PDF, instrument files, or plate images to preserve originals and extract results."
            action={
              experimentId ? (
                <Button asChild variant="outline" size="sm">
                  <Link href={`/experiments/${experimentId}/upload`}>
                    Upload or enter results
                  </Link>
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="rounded-md border border-border">
            <Table>
              <TableHeader>
                <TableRow className="bg-elevated/40 hover:bg-elevated/40">
                  <TableHead>Original filename</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>State</TableHead>
                  <TableHead>Uploader</TableHead>
                  <TableHead>Size / SHA-256</TableHead>
                  <TableHead>Uploaded (IST)</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {uploads.map((u) => {
                  const isDup = Boolean(
                    u.sha256 && (hashCounts.get(u.sha256) ?? 0) > 1
                  );
                  const uploaderName = u.uploader_id
                    ? profileMap.get(u.uploader_id) ?? u.uploader_id.slice(0, 8)
                    : "—";
                  return (
                    <TableRow key={u.id}>
                      <TableCell className="max-w-xs">
                        <div className="truncate font-medium text-foreground" title={u.filename}>
                          {u.filename}
                        </div>
                        {u.error ? (
                          <div className="mt-0.5 text-xs text-[var(--status-missing-fg)]">
                            {u.error}
                          </div>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        <Badge variant="neutral" className="font-scientific text-[11px]">
                          {fileTypeLabel(u.filename, u.mime)}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant={stateBadgeVariant(u.state)}>{u.state}</Badge>
                          {isDup ? (
                            <Badge variant="warning">Duplicate hash</Badge>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {uploaderName}
                      </TableCell>
                      <TableCell className="font-scientific text-xs text-muted-foreground">
                        <div>
                          {u.size_bytes !== null
                            ? `${(u.size_bytes / 1024).toFixed(1)} KB`
                            : "—"}
                        </div>
                        <div className="text-[11px]" title={u.sha256 ?? undefined}>
                          {u.sha256 ? u.sha256.slice(0, 10) : "—"}
                        </div>
                      </TableCell>
                      <TableCell className="font-scientific whitespace-nowrap text-xs text-muted-foreground">
                        {formatIst(u.created_at)}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex flex-wrap justify-end gap-2">
                          {u.filename.toLowerCase().endsWith(".arw") &&
                          (u.state === "needs_review" || u.state === "unsorted") ? (
                            <Button
                              type="button"
                              size="sm"
                              disabled={busyId === u.id}
                              onClick={() => handleConfirmFile(u.id)}
                              title="Mark raw chromatogram confirmed without adding sheet values"
                            >
                              <Check className="h-3.5 w-3.5" />
                              <span>Confirm file</span>
                            </Button>
                          ) : null}
                          <Button asChild size="sm" variant="outline">
                            <Link href={`/review/${u.id}`}>
                              <ExternalLink className="h-3.5 w-3.5" />
                              <span>Review</span>
                            </Link>
                          </Button>
                          {u.state !== "uploading" ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              disabled={busyId === u.id}
                              onClick={() => handleDownload(u.id)}
                            >
                              <Download className="h-3.5 w-3.5" />
                              <span>Original</span>
                            </Button>
                          ) : null}
                          {u.state === "uploading" || u.state === "failed" ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              disabled={busyId === u.id}
                              onClick={() => handleRetry(u.id)}
                            >
                              <RefreshCw className="h-3.5 w-3.5" />
                              <span>Retry</span>
                            </Button>
                          ) : null}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
