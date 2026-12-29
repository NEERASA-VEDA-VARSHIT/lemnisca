"use client";

import type { CSSProperties } from "react";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Bot,
  CheckCircle2,
  Sparkles,
  UserCheck,
} from "lucide-react";
import {
  buildFallbackOverviewFromFacts,
  computeExperimentFacts,
} from "@/lib/ai/facts";
import { isSummaryOutdated } from "@/lib/ai/prompts/summary";
import type {
  StoredOverviewBullet,
  StoredOverviewPayload,
  VerifiedEvidenceLink,
} from "@/lib/ai/schemas";
import type {
  ExpectationRow,
  Experiment,
  Measurement,
  Profile,
  ResultRow,
  Sample,
  SummaryRow,
  UploadRow,
} from "@/lib/db/types";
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

function EvidenceChips({
  evidence,
  onAnchorJump,
}: {
  evidence: VerifiedEvidenceLink[];
  onAnchorJump: (href: string) => void;
}) {
  if (evidence.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5 pt-1">
      <span className="text-xs text-muted-foreground">Source:</span>
      {evidence.map((ev) => {
        const cleanLabel = sanitizeDisplayText(ev.label);
        if (ev.href.startsWith("#")) {
          return (
            <button
              key={`${ev.kind}-${ev.id}-${ev.href}`}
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
            key={`${ev.kind}-${ev.id}-${ev.href}`}
            href={ev.href}
            className="inline-flex items-center gap-1 rounded border border-border bg-elevated px-2 py-0.5 text-xs font-medium text-primary transition-colors hover:border-primary/50 hover:bg-accent"
          >
            <span>{cleanLabel}</span>
            <ArrowUpRight className="h-3 w-3 shrink-0" />
          </Link>
        );
      })}
    </div>
  );
}

function ConciseBulletList({
  title,
  bullets,
  emptyLabel,
  onAnchorJump,
}: {
  title: string;
  bullets: StoredOverviewBullet[];
  emptyLabel?: string;
  onAnchorJump: (href: string) => void;
}) {
  return (
    <div className="space-y-1.5">
      <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {title}
      </h4>
      {bullets.length === 0 ? (
        emptyLabel ? (
          <p className="text-xs text-muted-foreground">{emptyLabel}</p>
        ) : null
      ) : (
        <ul className="space-y-2">
          {bullets.map((b, idx) => (
            <li
              key={idx}
              className="rounded-md border border-border bg-card p-3 text-sm"
            >
              <p className="leading-relaxed text-foreground">
                {sanitizeDisplayText(b.text)}
              </p>
              <EvidenceChips evidence={b.evidence} onAnchorJump={onAnchorJump} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function StructuredOverviewBody({
  payload,
  hasEnoughDataForTrend,
  onAnchorJump,
}: {
  payload: StoredOverviewPayload;
  hasEnoughDataForTrend: boolean;
  onAnchorJump: (href: string) => void;
}) {
  const isV3Structured =
    Array.isArray(payload.what_changed) ||
    Array.isArray(payload.check_before_trusting);

  if (isV3Structured) {
    const headline = sanitizeDisplayText(
      payload.headline || payload.executive_summary
    );
    const whatChanged = (payload.what_changed ?? []).slice(0, 3);
    const checkBeforeTrusting = (payload.check_before_trusting ?? []).slice(0, 2);

    return (
      <div className="space-y-4">
        <p className="text-sm font-medium leading-relaxed text-foreground">
          {headline}
        </p>

        <ConciseBulletList
          title="What changed"
          bullets={whatChanged}
          emptyLabel={
            hasEnoughDataForTrend
              ? "No changes selected."
              : "Too little unflagged timestamped data for a trend."
          }
          onAnchorJump={onAnchorJump}
        />

        {checkBeforeTrusting.length > 0 ? (
          <ConciseBulletList
            title="Check before trusting"
            bullets={checkBeforeTrusting}
            onAnchorJump={onAnchorJump}
          />
        ) : null}
      </div>
    );
  }

  // Legacy overview-v1 / overview-v2 format (marked Outdated above)
  return (
    <div className="space-y-3">
      <p className="text-sm leading-relaxed text-foreground">
        {sanitizeDisplayText(payload.executive_summary)}
      </p>
      <div className="space-y-2.5">
        {payload.statements.map((stmt, idx) => (
          <div
            key={idx}
            className="space-y-1.5 rounded-md border border-border bg-card p-3.5 text-sm"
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
            <EvidenceChips evidence={stmt.evidence} onAnchorJump={onAnchorJump} />
          </div>
        ))}
      </div>
    </div>
  );
}

export function ExperimentOverview({
  experiment,
  samples,
  measurements,
  results,
  expectations,
  uploads,
  profiles,
  latestSummary,
  sheet,
  aiEnabled,
  onAnchorJump,
}: {
  experiment: Experiment;
  samples: Sample[];
  measurements: Measurement[];
  results: ResultRow[];
  expectations: ExpectationRow[];
  uploads: UploadRow[];
  profiles: Profile[];
  latestSummary: SummaryRow | null;
  sheet: ExperimentSheet;
  aiEnabled: boolean;
  onAnchorJump: (href: string) => void;
}) {
  const router = useRouter();
  const [notes, setNotes] = useState(experiment.human_summary ?? "");
  const [savingNotes, setSavingNotes] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [generationFailedFallback, setGenerationFailedFallback] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const facts = useMemo(
    () =>
      computeExperimentFacts({
        experiment,
        samples,
        measurements,
        results,
        expectations,
        uploads,
        profiles,
      }),
    [experiment, samples, measurements, results, expectations, uploads, profiles]
  );

  const fallbackOverview = useMemo(
    () => buildFallbackOverviewFromFacts(facts),
    [facts]
  );

  const overview = latestSummary?.sentences ?? null;
  const outdated = isSummaryOutdated(latestSummary);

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
        experimentId: experiment.id,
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
    setGenerationFailedFallback(false);
    setGenerating(true);
    try {
      const res = await generateExperimentSummary({
        experimentId: experiment.id,
      });
      if (!res.ok) {
        setError(
          res.error ??
            "Failed to generate AI overview. Showing computed facts instead."
        );
        setGenerationFailedFallback(true);
        return;
      }
      setMessage("AI overview updated.");
      router.refresh();
    } finally {
      setGenerating(false);
    }
  }

  const showFactsFallback =
    !overview || !aiEnabled || generationFailedFallback;

  return (
    <div id="experiment-overview" className="grid gap-6 lg:grid-cols-12">
      {/* Left column: Researcher summary + Concise AI / Computed facts overview */}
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
                  {error && !generationFailedFallback ? (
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

        {/* 2. AI draft / Computed facts overview */}
        <Card className="border-dashed bg-elevated/30">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Bot className="h-4 w-4 text-muted-foreground" />
                  <CardTitle>AI-generated draft overview</CardTitle>
                  <Badge variant="neutral">AI draft</Badge>
                  {outdated ? (
                    <Badge variant="warning">
                      {latestSummary?.stale
                        ? "Outdated — data changed"
                        : "Outdated — old prompt"}
                    </Badge>
                  ) : null}
                </div>
                <CardDescription>
                  Pre-computed vessel trends and trust checks (max 80 words) with direct links to cells and files.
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
                    ? "Word pre-computed facts with AI and verify all numbers and links"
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
              ) : (
                <span>No AI draft generated yet</span>
              )}
              {!aiEnabled ? (
                <span>
                  AI off (<code>AI_ENABLED=false</code>) — showing computed facts
                </span>
              ) : null}
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            {error && generationFailedFallback ? (
              <p
                className="rounded-md border border-[var(--status-missing-border)] bg-[var(--status-missing-bg)] px-3 py-2 text-xs text-[var(--status-missing-fg)]"
                role="alert"
              >
                {error}
              </p>
            ) : null}

            {overview && !generationFailedFallback ? (
              <StructuredOverviewBody
                payload={overview}
                hasEnoughDataForTrend={facts.hasEnoughDataForTrend}
                onAnchorJump={onAnchorJump}
              />
            ) : null}

            {showFactsFallback ? (
              <div
                className={
                  overview && !generationFailedFallback
                    ? "space-y-3 border-t border-border/60 pt-3"
                    : "space-y-3"
                }
              >
                <p className="text-xs font-medium text-muted-foreground">
                  {generationFailedFallback
                    ? "Computed facts fallback (plain sentences):"
                    : !aiEnabled
                      ? "Computed facts (plain sentences — AI off):"
                      : "Computed facts preview (plain sentences):"}
                </p>
                <StructuredOverviewBody
                  payload={fallbackOverview}
                  hasEnoughDataForTrend={facts.hasEnoughDataForTrend}
                  onAnchorJump={onAnchorJump}
                />
              </div>
            ) : null}

            {/* Single concise line linking to Needs attention (never repeats the full list) */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/70 bg-background/60 px-3 py-2 text-xs">
              <span className="text-muted-foreground">
                {attentionCells.length > 0
                  ? `Needs attention: ${attentionCells.length} missing or flagged cell${attentionCells.length === 1 ? "" : "s"}.`
                  : "Needs attention: 0 missing or flagged cells."}
              </span>
              <a
                href="#needs-attention"
                className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
              >
                <span>Open Needs attention</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </a>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Right column: Single "Needs attention" box */}
      <div className="lg:col-span-4">
        <Card id="needs-attention">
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
              <div className="rounded-md border border-dashed border-border p-4 text-center">
                <CheckCircle2 className="mx-auto h-5 w-5 text-primary" />
                <p className="mt-2 text-sm font-medium text-foreground">
                  Nothing needs attention
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  No missing overdue cells or flagged results in this experiment.
                </p>
              </div>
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
