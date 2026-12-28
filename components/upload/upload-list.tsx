"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { UploadRow } from "@/lib/db/types";
import { formatIst } from "@/lib/domain/time";
import { finalizeUpload, getOriginalDownloadUrl } from "@/server/actions/uploads";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export function UploadList({ uploads }: { uploads: UploadRow[] }) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const hashCounts = new Map<string, number>();
  for (const u of uploads) {
    if (u.sha256) {
      hashCounts.set(u.sha256, (hashCounts.get(u.sha256) ?? 0) + 1);
    }
  }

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

  return (
    <Card>
      <CardHeader>
        <CardTitle>Files &amp; uploads ({uploads.length})</CardTitle>
        <CardDescription>
          Immutable original files in private storage. Download originals anytime or open review to confirm values.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {error ? (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}

        {uploads.length === 0 ? (
          <p className="text-sm text-muted-foreground">No files uploaded yet.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>File</TableHead>
                <TableHead>State</TableHead>
                <TableHead>Size</TableHead>
                <TableHead>SHA-256</TableHead>
                <TableHead>Uploaded (IST)</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {uploads.map((u) => {
                const isDup = Boolean(u.sha256 && (hashCounts.get(u.sha256) ?? 0) > 1);
                return (
                  <TableRow key={u.id}>
                    <TableCell>
                      <div className="font-medium">{u.filename}</div>
                      {u.error ? (
                        <div className="text-xs text-destructive">{u.error}</div>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-1">
                        <Badge variant="outline">{u.state}</Badge>
                        {isDup ? (
                          <Badge variant="secondary">Duplicate hash</Badge>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {u.size_bytes !== null
                        ? `${(u.size_bytes / 1024).toFixed(1)} KB`
                        : "—"}
                    </TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      {u.sha256 ? u.sha256.slice(0, 10) : "—"}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs">
                      {formatIst(u.created_at)}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-2">
                        <Button asChild size="sm" variant="outline">
                          <Link href={`/review/${u.id}`}>Review</Link>
                        </Button>
                        {u.state !== "uploading" ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={busyId === u.id}
                            onClick={() => handleDownload(u.id)}
                          >
                            Download original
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
                            Retry
                          </Button>
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
