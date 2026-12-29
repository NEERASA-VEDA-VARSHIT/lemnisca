"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpRight, MessageSquare, Trash2 } from "lucide-react";
import type { Measurement, Profile, ResultRow, Sample } from "@/lib/db/types";
import { formatIst } from "@/lib/domain/time";
import { addComment, deleteComment } from "@/server/actions/comments";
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
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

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
  onAnchorJump,
}: {
  experimentId: string;
  comments: ExperimentCommentItem[];
  profiles: Profile[];
  results: ResultRow[];
  samples: Sample[];
  measurements: Measurement[];
  currentUserId: string;
  isAdmin: boolean;
  onAnchorJump?: (href: string) => void;
}) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [resultId, setResultId] = useState("");
  const [scopeFilter, setScopeFilter] = useState<"all" | "experiment" | "result">(
    "all"
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const profileMap = new Map(profiles.map((p) => [p.id, p]));
  const sampleMap = new Map(samples.map((s) => [s.id, s]));
  const measMap = new Map(measurements.map((m) => [m.id, m]));
  const resultMap = new Map(results.map((r) => [r.id, r]));

  const filteredComments = useMemo(() => {
    if (scopeFilter === "experiment") {
      return comments.filter((c) => !c.result_id);
    }
    if (scopeFilter === "result") {
      return comments.filter((c) => Boolean(c.result_id));
    }
    return comments;
  }, [comments, scopeFilter]);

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
      <CardHeader className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <CardTitle>Discussion ({comments.length})</CardTitle>
            <CardDescription>
              Collaborate with experiment-level lab notes or link comments directly to a confirmed result cell.
            </CardDescription>
          </div>
          {comments.length > 0 ? (
            <div className="w-full sm:w-48">
              <Select
                aria-label="Filter discussion comments"
                value={scopeFilter}
                onChange={(e) =>
                  setScopeFilter(
                    e.target.value as "all" | "experiment" | "result"
                  )
                }
              >
                <option value="all">All notes ({comments.length})</option>
                <option value="experiment">Experiment-level only</option>
                <option value="result">Result-linked only</option>
              </Select>
            </div>
          ) : null}
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        <form
          onSubmit={onSubmit}
          className="space-y-3 rounded-lg border border-border bg-elevated/30 p-4"
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5 sm:col-span-2">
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
            <div className="space-y-1.5">
              <Label htmlFor="comment-result">Scope / link to result</Label>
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
            <p
              className="rounded-md border border-[var(--status-missing-border)] bg-[var(--status-missing-bg)] px-3 py-2 text-sm text-[var(--status-missing-fg)]"
              role="alert"
            >
              {error}
            </p>
          ) : null}
          <div className="flex justify-end">
            <Button type="submit" size="sm" disabled={busy}>
              {busy ? "Posting..." : "Post comment"}
            </Button>
          </div>
        </form>

        {comments.length === 0 ? (
          <EmptyState
            icon={<MessageSquare className="h-5 w-5" />}
            title="No comments yet"
            description="Start a thread above for general experiment notes or tie feedback to a specific measurement result."
          />
        ) : filteredComments.length === 0 ? (
          <EmptyState
            title="No comments match this filter"
            action={
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setScopeFilter("all")}
              >
                Show all notes
              </Button>
            }
          />
        ) : (
          <div className="space-y-2.5">
            {filteredComments.map((c) => {
              const author = c.author_id ? profileMap.get(c.author_id) : null;
              const linked = c.result_id ? resultMap.get(c.result_id) : null;
              const canDelete = c.author_id === currentUserId || isAdmin;
              const cellHref = linked
                ? `#cell-${linked.sample_id}-${linked.measurement_id}`
                : null;

              return (
                <div
                  key={c.id}
                  className="space-y-2 rounded-md border border-border bg-card p-3.5 text-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-foreground">
                        {author?.name ?? "Lab member"}
                      </span>
                      <span className="font-scientific">
                        {formatIst(c.created_at)}
                      </span>
                      {linked && cellHref ? (
                        onAnchorJump ? (
                          <button
                            type="button"
                            onClick={() => onAnchorJump(cellHref)}
                            className="inline-flex items-center gap-1 rounded border border-border bg-elevated px-2 py-0.5 text-[11px] font-medium text-primary hover:border-primary/50"
                          >
                            <span className="font-scientific">
                              {sampleMap.get(linked.sample_id)?.label ?? "Sample"}
                            </span>
                            <span>&middot;</span>
                            <span>
                              {measMap.get(linked.measurement_id)?.name ?? "Result"}
                            </span>
                            <ArrowUpRight className="h-3 w-3" />
                          </button>
                        ) : (
                          <a href={cellHref} className="inline-flex items-center">
                            <Badge variant="info">
                              {sampleMap.get(linked.sample_id)?.label ?? "Sample"} &middot;{" "}
                              {measMap.get(linked.measurement_id)?.name ?? "Result"}
                            </Badge>
                          </a>
                        )
                      ) : (
                        <Badge variant="neutral">Experiment note</Badge>
                      )}
                    </div>

                    {canDelete ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onDelete(c.id)}
                        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-muted-foreground hover:text-destructive focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Delete</span>
                      </button>
                    ) : null}
                  </div>
                  <p className="whitespace-pre-wrap leading-relaxed text-foreground">
                    {c.body}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
