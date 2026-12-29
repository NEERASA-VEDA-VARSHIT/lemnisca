"use client";

import type { CSSProperties } from "react";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowUpRight,
  Bot,
  CheckCircle2,
  Sparkles,
  UserCheck,
} from "lucide-react";
import type { SummaryRow } from "@/lib/db/types";
import type { ExperimentSheet } from "@/lib/domain/sheet";
import { stripUuidsFromText } from "@/lib/domain/text";
import { formatIst } from "@/lib/domain/time";
import {
  generateExperimentSummary,
  saveHumanSummary,
} from "@/server/actions/summary";
import { ContactDisplay } from "@/components/sheet/contact-display";
import { StatusBadge } from "@/components/sheet/status-badge";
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
import { Textarea } from "@/components/ui/textarea";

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

function sanitizeDisplayText(text: string): string {
  return stripUuidsFromText(text.replace(/&nearr;/gi, ""));
}

export function ExperimentOverview({
  experimentId,
  humanSummary,
  latestSummary,
  sheet,
  aiEnabled,
  onAnchorJump,
}: {
  experimentId: string;
  humanSummary: string | null;
  latestSummary: SummaryRow | null;
  sheet: ExperimentSheet;
  aiEnabled: boolean;
  onAnchorJump: (href: string) => void;
}) {
  const router = useRouter();
  const [notes, setNotes] = useState(humanSummary ?? "");
  const [savingNotes, setSavingNotes] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const overview = latestSummary?.sentences ?? null;

  const attentionCells = sheet.rows.flatMap((row) =>
    sheet.columns.flatMap((col) => {
      const cell = row.cells[col.id];
      if (!cell || (cell.status !== "missing" && cell.status !== "flagged")) {
        return [];
      }
      const primary = cell.primaryResult;
      const valueDisplay = primary
        ? primary.value !== null
          ? `${primary.value}${primary.unit ? ` ${primary.unit}` : ""}`
          : primary.value_text ?? null
        : null;
      return [
        {
          key: `${row.sample.id}:${col.id}`,
          href: `#cell-${row.sample.id}-${col.id}`,
          sampleLabel: row.sample.label,
          measurementName: col.name,
          status: cell.status as "missing" | "flagged",
          contact: cell.contact,
          valueDisplay,
        },
      ];
    })
  );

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

  return (
    <div id="experiment-overview" className="grid gap-6 lg:grid-cols-12">
      {/* Left column: Researcher summary + AI draft with evidence links */}
      <div className="space-y-6 lg:col-span-8">
        {/* 1. Researcher summary */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center gap-2">
              <UserCheck className="h-4 w-4 text-primary" />
              <CardTitle>Researcher summary</CardTitle>
              <Badge variant="info">Authoritative</Badge>
            </div>
            <CardDescription>
              Human-authored protocol notes and experimental conclusions. Never overwritten by AI.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={onSaveNotes} className="space-y-3">
              <Textarea
                id="human-summary"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Record experimental goals, strain/media conditions, or researcher conclusions..."
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs">
                  {error ? (
                    <span className="text-destructive" role="alert">
                      {error}
                    </span>
                  ) : null}
                  {message ? (
                    <span className="text-[var(--status-done-fg)]">{message}</span>
                  ) : null}
                </div>
                <Button type="submit" size="sm" disabled={savingNotes}>
                  {savingNotes ? "Saving..." : "Save researcher notes"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* 2. AI draft with evidence links */}
        <Card className="border-dashed bg-elevated/30">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Bot className="h-4 w-4 text-muted-foreground" />
                  <CardTitle>AI-generated draft overview</CardTitle>
                  <Badge variant="neutral">AI draft</Badge>
                  {latestSummary?.stale ? (
                    <Badge variant="warning">Outdated — data changed</Badge>
                  ) : null}
                </div>
                <CardDescription>
                  Synthesized from confirmed results, gaps, and uploaded files. Click any evidence chip to jump to the source record.
                </CardDescription>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!aiEnabled || generating}
                onClick={onGenerateOverview}
                title={
                  aiEnabled
                    ? "Generate or refresh AI overview from current experiment evidence"
                    : "AI_ENABLED=false"
                }
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>
                  {generating
                    ? "Generating..."
                    : latestSummary
                      ? "Refresh AI draft"
                      : "Generate AI draft"}
                </span>
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-muted-foreground">
              {latestSummary ? (
                <span className="font-scientific">
                  Generated {formatIst(latestSummary.created_at)}
                  {latestSummary.model ? ` · ${latestSummary.model}` : ""}
                </span>
              ) : null}
              {!aiEnabled ? (
                <span>
                  AI generation disabled (<code>AI_ENABLED=false</code>)
                </span>
              ) : null}
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            {overview ? (
              <>
                <p className="text-sm leading-relaxed text-foreground">
                  {sanitizeDisplayText(overview.executive_summary)}
                </p>
                <p className="font-scientific text-xs text-muted-foreground">
                  Context snapshot: {overview.counts.confirmed_results} confirmed result(s) ·{" "}
                  {overview.counts.uploads} file(s) · {overview.counts.samples} sample(s)
                  {overview.counts.missing_gaps > 0
                    ? ` · ${overview.counts.missing_gaps} overdue gap(s)`
                    : ""}
                </p>

                <div className="space-y-2.5">
                  {overview.statements.map((stmt, idx) => (
                    <div
                      key={idx}
                      className="space-y-2 rounded-md border border-border bg-card p-3.5 text-sm"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <p className="flex-1 leading-relaxed text-foreground">
                          {sanitizeDisplayText(stmt.text)}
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
                          {stmt.evidence.map((ev) => {
                            const cleanLabel = sanitizeDisplayText(ev.label);
                            if (ev.href.startsWith("#")) {
                              return (
                                <button
                                  key={`${ev.kind}-${ev.id}`}
                                  type="button"
                                  onClick={() => onAnchorJump(ev.href)}
                                  className="inline-flex items-center gap-1 rounded border border-border bg-elevated px-2 py-0.5 text-xs font-medium text-primary transition-colors hover:border-primary/50 hover:bg-accent"
                                >
                                  <span>{cleanLabel}</span>
                                  <ArrowUpRight className="h-3 w-3 shrink-0" />
                                </button>
                              );
                            }
                            return (
                              <Link
                                key={`${ev.kind}-${ev.id}`}
                                href={ev.href}
                                className="inline-flex items-center gap-1 rounded border border-border bg-elevated px-2 py-0.5 text-xs font-medium text-primary transition-colors hover:border-primary/50 hover:bg-accent"
                              >
                                <span>{cleanLabel}</span>
                                <ArrowUpRight className="h-3 w-3 shrink-0" />
                              </Link>
                            );
                          })}
                        </div>
                      ) : null}

                      {stmt.limitations.length > 0 ? (
                        <p className="text-xs text-[var(--status-pending-fg)]">
                          Caveat / unresolved:{" "}
                          {stmt.limitations
                            .map((lim) => sanitizeDisplayText(lim))
                            .filter(Boolean)
                            .join("; ")}
                        </p>
                      ) : null}
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <EmptyState
                icon={<Bot className="h-5 w-5" />}
                title="No AI draft generated yet"
                description={
                  aiEnabled
                    ? 'Click "Generate AI draft" above to synthesize verified evidence links from confirmed data and uploaded files.'
                    : "AI overview has not been generated. All sheet, upload, and manual workflows remain available with AI turned off."
                }
              />
            )}
          </CardContent>
        </Card>
      </div>

      {/* Right column: Single "Needs attention" box */}
      <div className="lg:col-span-4">
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-[var(--status-pending-fg)]" />
                <CardTitle>Needs attention ({attentionCells.length})</CardTitle>
              </div>
            </div>
            <CardDescription>
              Missing and flagged cells requiring follow-up, with assigned contact and direct sheet link.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {attentionCells.length === 0 ? (
              <EmptyState
                icon={<CheckCircle2 className="h-5 w-5 text-primary" />}
                title="Nothing needs attention"
                description="No missing overdue cells or flagged results in this experiment."
              />
            ) : (
              <div className="divide-y divide-border rounded-md border border-border bg-card">
                {attentionCells.map((item) => (
                  <div
                    key={item.key}
                    className="flex flex-col gap-2 p-3 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge status={item.status} />
                          <span className="font-scientific font-semibold text-foreground">
                            {item.sampleLabel}
                          </span>
                          <span className="text-muted-foreground">&middot;</span>
                          <span className="font-medium text-foreground">
                            {item.measurementName}
                          </span>
                        </div>
                        {item.valueDisplay ? (
                          <p className="font-scientific text-muted-foreground">
                            Value: {item.valueDisplay}
                          </p>
                        ) : null}
                        <div>
                          <ContactDisplay contact={item.contact} />
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => onAnchorJump(item.href)}
                        className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-1 text-xs font-medium text-primary transition-colors hover:bg-elevated hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        aria-label={`Open ${item.sampleLabel} ${item.measurementName} on Data tab`}
                      >
                        <span>Go to cell</span>
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
