"use client";

import type { CSSProperties } from "react";
import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Bot,
  ChevronDown,
  ChevronUp,
  Sparkles,
} from "lucide-react";
import type { ProjectOverviewPayload } from "@/lib/ai/project-summary";
import type { Experiment, SummaryRow } from "@/lib/db/types";
import { stripUuidsFromText } from "@/lib/domain/text";
import { formatIst } from "@/lib/domain/time";
import { generateProjectSummary } from "@/server/actions/summary";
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

const CATEGORY_STYLE: Record<string, CSSProperties> = {
  summary: {
    backgroundColor: "var(--status-neutral-bg)",
    color: "var(--status-neutral-fg)",
    borderColor: "var(--status-neutral-border)",
  },
  observation: {
    backgroundColor: "var(--status-done-bg)",
    color: "var(--status-done-fg)",
    borderColor: "var(--status-done-border)",
  },
  warning: {
    backgroundColor: "var(--status-pending-bg)",
    color: "var(--status-pending-fg)",
    borderColor: "var(--status-pending-border)",
  },
  interpretation: {
    backgroundColor: "var(--status-info-bg)",
    color: "var(--status-info-fg)",
    borderColor: "var(--status-info-border)",
  },
};

export function ProjectAiOverview({
  projectId,
  experiments,
  latestSummaryByExperiment,
  aiEnabled,
}: {
  projectId: string;
  experiments: Experiment[];
  latestSummaryByExperiment: Record<string, SummaryRow>;
  aiEnabled: boolean;
}) {
  const [expanded, setExpanded] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [synthesized, setSynthesized] = useState<{
    overview: ProjectOverviewPayload;
    model: string;
    generatedAt: string;
  } | null>(null);

  const savedEntries = experiments
    .map((exp) => ({
      exp,
      summary: latestSummaryByExperiment[exp.id] ?? null,
    }))
    .filter(
      (item): item is { exp: Experiment; summary: SummaryRow } =>
        Boolean(item.summary)
    );

  const hasAnyStale = savedEntries.some((item) => item.summary.stale);

  async function handleGenerate() {
    setError(null);
    setGenerating(true);
    try {
      const res = await generateProjectSummary({ projectId });
      if (!res.ok || !res.overview) {
        setError(res.error ?? "Failed to generate project AI overview.");
        return;
      }
      setSynthesized({
        overview: res.overview,
        model: res.model ?? "",
        generatedAt: res.generatedAt ?? new Date().toISOString(),
      });
      setExpanded(true);
    } finally {
      setGenerating(false);
    }
  }

  return (
    <Card className="border-dashed bg-elevated/30">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Bot className="h-4 w-4 text-muted-foreground" />
            <CardTitle>AI project overview</CardTitle>
            <Badge variant="neutral">AI draft</Badge>
            {hasAnyStale && !synthesized ? (
              <Badge variant="warning">Outdated</Badge>
            ) : null}
          </div>
          <CardDescription>
            Cross-experiment AI summary and saved experiment drafts. Never modifies confirmed lab data.
          </CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!aiEnabled || generating || experiments.length === 0}
            onClick={handleGenerate}
            title={
              !aiEnabled
                ? "AI_ENABLED=false"
                : experiments.length === 0
                  ? "Add an experiment first"
                  : "Synthesize a cross-experiment AI overview"
            }
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>
              {generating
                ? "Synthesizing..."
                : synthesized
                  ? "Refresh AI overview"
                  : "Generate AI overview"}
            </span>
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? (
              <>
                <ChevronUp className="h-4 w-4" />
                <span>Collapse</span>
              </>
            ) : (
              <>
                <ChevronDown className="h-4 w-4" />
                <span>Expand</span>
              </>
            )}
          </Button>
        </div>
      </CardHeader>

      {expanded ? (
        <CardContent className="space-y-4">
          {!aiEnabled ? (
            <p className="text-xs text-muted-foreground">
              AI generation is off (<code>AI_ENABLED=false</code>). Saved experiment drafts remain visible below.
            </p>
          ) : null}

          {error ? (
            <p
              className="rounded-md border border-[var(--status-missing-border)] bg-[var(--status-missing-bg)] px-3 py-2 text-xs text-[var(--status-missing-fg)]"
              role="alert"
            >
              {error}
            </p>
          ) : null}

          {synthesized ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span className="font-scientific">
                  Synthesized on demand {formatIst(synthesized.generatedAt)}
                  {synthesized.model ? ` · ${synthesized.model}` : ""}
                </span>
                <span className="font-scientific">
                  {synthesized.overview.counts.experiments} run(s) ·{" "}
                  {synthesized.overview.counts.confirmed_results} confirmed result(s) ·{" "}
                  {synthesized.overview.counts.missing_gaps} missing ·{" "}
                  {synthesized.overview.counts.flagged_results} flagged
                </span>
              </div>

              <p className="text-sm leading-relaxed text-foreground">
                {stripUuidsFromText(synthesized.overview.executive_summary)}
              </p>

              <div className="space-y-2.5">
                {synthesized.overview.statements.map((stmt, idx) => (
                  <div
                    key={idx}
                    className="space-y-2 rounded-md border border-border bg-card p-3 text-sm"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <p className="flex-1 leading-relaxed text-foreground">
                        {stripUuidsFromText(stmt.text)}
                      </p>
                      <span
                        style={CATEGORY_STYLE[stmt.category] ?? CATEGORY_STYLE.summary}
                        className="inline-flex shrink-0 items-center rounded border px-2 py-0.5 text-[11px] font-medium capitalize"
                      >
                        {stmt.category}
                      </span>
                    </div>

                    {stmt.evidence.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <span className="text-xs text-muted-foreground">
                          Evidence:
                        </span>
                        {stmt.evidence.map((ev) => (
                          <Link
                            key={`${ev.kind}-${ev.id}`}
                            href={ev.href}
                            className="inline-flex items-center gap-1 rounded border border-border bg-elevated px-2 py-0.5 text-xs font-medium text-primary transition-colors hover:border-primary/50 hover:bg-accent"
                          >
                            <span>{stripUuidsFromText(ev.label)}</span>
                            <ArrowUpRight className="h-3 w-3 shrink-0" />
                          </Link>
                        ))}
                      </div>
                    ) : null}

                    {stmt.limitations.length > 0 ? (
                      <p className="text-xs text-[var(--status-pending-fg)]">
                        Caveat:{" "}
                        {stmt.limitations
                          .map((lim) => stripUuidsFromText(lim))
                          .filter(Boolean)
                          .join("; ")}
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          ) : savedEntries.length > 0 ? (
            <div className="space-y-2.5">
              <p className="text-xs text-muted-foreground">
                Showing latest saved AI drafts from experiments in this project:
              </p>
              {savedEntries.map(({ exp, summary }) => (
                <div
                  key={exp.id}
                  className="space-y-1.5 rounded-md border border-border bg-card p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline" className="font-scientific">
                        {exp.code}
                      </Badge>
                      <span className="text-xs font-semibold text-foreground">
                        {exp.name}
                      </span>
                      {summary.stale ? (
                        <Badge variant="warning">Outdated</Badge>
                      ) : null}
                    </div>
                    <Link
                      href={`/experiments/${exp.id}?view=overview`}
                      className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                    >
                      <span>View evidence</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                  <p className="line-clamp-3 text-xs leading-relaxed text-muted-foreground">
                    {stripUuidsFromText(summary.sentences.executive_summary)}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={<Bot className="h-5 w-5" />}
              title="No AI project overview yet"
              description={
                aiEnabled
                  ? 'Click "Generate AI overview" above to summarize runs, confirmed results, gaps, and uploaded files across this project.'
                  : "Generate an experiment overview inside an experiment run, or enable AI to synthesize a project summary."
              }
            />
          )}
        </CardContent>
      ) : null}
    </Card>
  );
}
