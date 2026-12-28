"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Measurement, Profile, ResultRow, Sample } from "@/lib/db/types";
import { formatIst } from "@/lib/domain/time";
import { addComment, deleteComment } from "@/server/actions/comments";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export interface ExperimentCommentItem {
  id: string;
  result_id: string | null;
  author_id: string | null;
  body: string;
  created_at: string;
}

export function ExperimentComments({
  experimentId,
  comments,
  profiles,
  results,
  samples,
  measurements,
  currentUserId,
  isAdmin,
}: {
  experimentId: string;
  comments: ExperimentCommentItem[];
  profiles: Profile[];
  results: ResultRow[];
  samples: Sample[];
  measurements: Measurement[];
  currentUserId: string;
  isAdmin: boolean;
}) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [resultId, setResultId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const profileMap = new Map(profiles.map((p) => [p.id, p]));
  const sampleMap = new Map(samples.map((s) => [s.id, s]));
  const measMap = new Map(measurements.map((m) => [m.id, m]));
  const resultMap = new Map(results.map((r) => [r.id, r]));

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await addComment({
        experimentId,
        resultId: resultId || null,
        body,
      });
      if (!res.ok) {
        setError(res.error ?? "Failed to post comment");
        return;
      }
      setBody("");
      setResultId("");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(commentId: string) {
    setError(null);
    setBusy(true);
    try {
      const res = await deleteComment({ experimentId, commentId });
      if (!res.ok) {
        setError(res.error ?? "Failed to delete comment");
        return;
      }
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card id="comments">
      <CardHeader>
        <CardTitle>Comments ({comments.length})</CardTitle>
        <CardDescription>
          Discuss observations, flag explanations, or link notes to a specific confirmed result.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form onSubmit={onSubmit} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="comment-body">Add comment</Label>
              <Textarea
                id="comment-body"
                required
                rows={2}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Note an observation, dilution check, or follow-up question..."
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="comment-result">Link to result (optional)</Label>
              <Select
                id="comment-result"
                value={resultId}
                onChange={(e) => setResultId(e.target.value)}
              >
                <option value="">General experiment note</option>
                {results
                  .filter((r) => r.is_primary)
                  .map((r) => {
                    const s = sampleMap.get(r.sample_id)?.label ?? "Sample";
                    const m = measMap.get(r.measurement_id)?.name ?? "Meas";
                    const val =
                      r.value !== null ? `${r.value} ${r.unit ?? ""}` : r.value_text ?? "";
                    return (
                      <option key={r.id} value={r.id}>
                        {s} · {m}: {val}
                      </option>
                    );
                  })}
              </Select>
            </div>
          </div>
          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}
          <Button type="submit" size="sm" disabled={busy}>
            {busy ? "Posting..." : "Post comment"}
          </Button>
        </form>

        {comments.length === 0 ? (
          <p className="text-sm text-muted-foreground">No comments yet.</p>
        ) : (
          <div className="space-y-2">
            {comments.map((c) => {
              const author = c.author_id ? profileMap.get(c.author_id) : null;
              const linked = c.result_id ? resultMap.get(c.result_id) : null;
              const canDelete = c.author_id === currentUserId || isAdmin;
              return (
                <div key={c.id} className="rounded-md border p-3 text-sm space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-foreground">
                        {author?.name ?? "Lab member"}
                      </span>
                      <span>{formatIst(c.created_at)}</span>
                      {linked ? (
                        <a
                          href={`#cell-${linked.sample_id}-${linked.measurement_id}`}
                          className="inline-flex items-center"
                        >
                          <Badge variant="outline">
                            {sampleMap.get(linked.sample_id)?.label ?? "Sample"} &middot;{" "}
                            {measMap.get(linked.measurement_id)?.name ?? "Result"}
                          </Badge>
                        </a>
                      ) : null}
                    </div>
                    {canDelete ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onDelete(c.id)}
                        className="text-xs text-muted-foreground hover:text-destructive"
                      >
                        Delete
                      </button>
                    ) : null}
                  </div>
                  <p className="whitespace-pre-wrap">{c.body}</p>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
