"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { SummaryRow, UploadRow } from "@/lib/db/types";
import { formatIst } from "@/lib/domain/time";
import {
  generateExperimentSummary,
  saveHumanSummary,
} from "@/server/actions/summary";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

const CATEGORY_STYLE: Record<string, string> = {
  summary: "border-slate-200 bg-slate-50 text-slate-800",
  observation: "border-emerald-200 bg-emerald-50 text-emerald-800",
  warning: "border-amber-200 bg-amber-50 text-amber-900",
  interpretation: "border-blue-200 bg-blue-50 text-blue-800",
};

export function ExperimentOverview({
  experimentId,
  humanSummary,
  latestSummary,
  uploads,
  confirmedCount,
  aiEnabled,
}: {
  experimentId: string;
  humanSummary: string | null;
  latestSummary: SummaryRow | null;
  uploads: UploadRow[];
  confirmedCount: number;
  aiEnabled: boolean;
}) {
  const router = useRouter();
  const [notes, setNotes] = useState(humanSummary ?? "");
  const [savingNotes, setSavingNotes] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function onSaveNotes(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setSavingNotes(true);
    try {
      const res = await saveHumanSummary({
        experimentId,
        humanSummary: notes,
      });
      if (!res.ok) {
        setError(res.error ?? "Failed to save researcher summary");
        return;
      }
      setMessage("Researcher summary saved.");
      router.refresh();
    } finally {
      setSavingNotes(false);
    }
  }

  async function onGenerateOverview() {
    setError(null);
    setMessage(null);
    setGenerating(true);
    try {
      const res = await generateExperimentSummary({ experimentId });
      if (!res.ok) {
        setError(res.error ?? "Failed to generate AI overview");
        return;
      }
      setMessage("AI overview updated.");
      router.refresh();
    } finally {
      setGenerating(false);
    }
  }

  const overview = latestSummary?.sentences ?? null;

  return (
    <Card id="experiment-overview">
      <CardHeader className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle>Experiment overview &amp; evidence</CardTitle>
            <CardDescription>
              Researcher notes stay separate from AI drafts. Click any evidence link to jump straight to the underlying cell or source file.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={!aiEnabled || generating}
              onClick={onGenerateOverview}
              title={
                aiEnabled
                  ? "Generate or refresh AI overview from current experiment evidence"
                  : "AI_ENABLED=false"
              }
            >
              {generating
                ? "Generating..."
                : latestSummary
                  ? "Refresh AI overview"
                  : "Generate AI overview"}
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-6">
        {/* Researcher-owned summary */}
        <form onSubmit={onSaveNotes} className="space-y-2">
          <div className="flex items-center justify-between">
            <label htmlFor="human-summary" className="text-sm font-medium">
              Researcher summary (authoritative)
            </label>
            <Button type="submit" size="sm" variant="secondary" disabled={savingNotes}>
              {savingNotes ? "Saving..." : "Save notes"}
            </Button>
          </div>
          <Textarea
            id="human-summary"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Record experimental goals, conditions, or conclusions..."
          />
        </form>

        {/* AI Draft Overview with verified evidence links */}
        <div className="space-y-3 rounded-lg border bg-muted/20 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary">AI draft</Badge>
              {latestSummary ? (
                <>
                  <span className="text-xs text-muted-foreground">
                    Generated {formatIst(latestSummary.created_at)}
                    {latestSummary.model ? ` · ${latestSummary.model}` : ""}
                  </span>
                  {latestSummary.stale ? (
                    <Badge className="border-amber-300 bg-amber-100 text-amber-900">
                      Outdated — data changed
                    </Badge>
                  ) : null}
                </>
              ) : null}
            </div>
            {!aiEnabled ? (
              <span className="text-xs text-muted-foreground">
                AI is off (<code>AI_ENABLED=false</code>)
              </span>
            ) : null}
          </div>

          {overview ? (
            <div className="space-y-4">
              <p className="text-sm leading-relaxed">{overview.executive_summary}</p>
              <p className="text-xs text-muted-foreground">
                Generated from {overview.counts.confirmed_results} confirmed result(s),{" "}
                {overview.counts.uploads} file(s), {overview.counts.samples} sample(s)
                {overview.counts.missing_gaps > 0
                  ? `, ${overview.counts.missing_gaps} overdue gap(s)`
                  : ""}
                .
              </p>

              <div className="space-y-2">
                {overview.statements.map((stmt, idx) => (
                  <div
                    key={idx}
                    className="rounded-md border bg-background p-3 text-sm space-y-1.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <p className="flex-1">{stmt.text}</p>
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[11px] ${CATEGORY_STYLE[stmt.category] ?? ""}`}
                      >
                        {stmt.category}
                      </span>
                    </div>

                    {stmt.evidence.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <span className="text-xs text-muted-foreground">Evidence:</span>
                        {stmt.evidence.map((ev) =>
                          ev.href.startsWith("#") ? (
                            <a
                              key={`${ev.kind}-${ev.id}`}
                              href={ev.href}
                              className="rounded border bg-muted/40 px-2 py-0.5 text-xs text-primary underline underline-offset-2 hover:bg-muted"
                            >
                              {ev.label} &nearr;
                            </a>
                          ) : (
                            <Link
                              key={`${ev.kind}-${ev.id}`}
                              href={ev.href}
                              className="rounded border bg-muted/40 px-2 py-0.5 text-xs text-primary underline underline-offset-2 hover:bg-muted"
                            >
                              {ev.label} &nearr;
                            </Link>
                          )
                        )}
                      </div>
                    ) : null}

                    {stmt.limitations.length > 0 ? (
                      <p className="text-xs text-muted-foreground">
                        Limitation: {stmt.limitations.join("; ")}
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              {aiEnabled
                ? 'Click "Generate AI overview" to summarize confirmed data, gaps, and uploaded sources with clickable evidence links.'
                : "AI overview has not been generated yet. All sheet, upload, and manual entry workflows remain available with AI off."}
            </p>
          )}
        </div>

        {/* Layer 2 quick evidence navigation */}
        <div className="space-y-2">
          <div className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
            Explore evidence ({confirmedCount} confirmed result{confirmedCount === 1 ? "" : "s"}, {uploads.length} file{uploads.length === 1 ? "" : "s"})
          </div>
          <div className="flex flex-wrap gap-2">
            <a
              href="#experiment-sheet"
              className="rounded-md border px-3 py-1.5 text-xs hover:bg-muted/50"
            >
              Experiment sheet ({confirmedCount} values) &darr;
            </a>
            {uploads.slice(0, 6).map((u) => (
              <Link
                key={u.id}
                href={`/review/${u.id}`}
                className="rounded-md border px-3 py-1.5 text-xs hover:bg-muted/50"
              >
                {u.filename} <span className="text-muted-foreground">({u.state})</span> &nearr;
              </Link>
            ))}
          </div>
        </div>

        {error ? (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}
        {message ? <p className="text-sm text-emerald-700">{message}</p> : null}
      </CardContent>
    </Card>
  );
}
