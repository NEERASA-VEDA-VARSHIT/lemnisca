"use client";

import type { CSSProperties } from "react";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Bot,
  FileText,
  History,
  Settings2,
  Sparkles,
  UserCheck,
} from "lucide-react";
import type {
  AuditLogRow,
  ExpectationRow,
  Measurement,
  Profile,
  SummaryRow,
  UploadRow,
} from "@/lib/db/types";
import type { CellStatus } from "@/lib/domain/status";
import { formatIst } from "@/lib/domain/time";
import {
  generateExperimentSummary,
  saveHumanSummary,
} from "@/server/actions/summary";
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
import type { ExperimentWorkspaceView } from "@/lib/domain/workspace";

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
  return text
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "")
    .replace(/\(\s*(?:id\s*:?\s*)?\)/gi, "")
    .replace(/\[\s*(?:id\s*:?\s*)?\]/gi, "")
    .replace(/&nearr;/gi, "")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .trim();
}

export function ExperimentOverview({
  experimentId,
  humanSummary,
  latestSummary,
  uploads,
  samplesCount,
  measurementsCount,
  confirmedCount,
  sheetCounts,
  expectations,
  measurements,
  auditLogs,
  profiles,
  aiEnabled,
  onNavigateView,
  onAnchorJump,
}: {
  experimentId: string;
  humanSummary: string | null;
  latestSummary: SummaryRow | null;
  uploads: UploadRow[];
  samplesCount: number;
  measurementsCount: number;
  confirmedCount: number;
  sheetCounts: Record<CellStatus, number>;
  expectations: ExpectationRow[];
  measurements: Measurement[];
  auditLogs: AuditLogRow[];
  profiles: Profile[];
  aiEnabled: boolean;
  onNavigateView: (view: ExperimentWorkspaceView, hash?: string) => void;
  onAnchorJump: (href: string) => void;
}) {
  const router = useRouter();
  const [notes, setNotes] = useState(humanSummary ?? "");
  const [savingNotes, setSavingNotes] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const measMap = new Map(measurements.map((m) => [m.id, m]));
  const profileMap = new Map(profiles.map((p) => [p.id, p.name]));

  const attentionUploads = uploads.filter(
    (u) =>
      u.state === "needs_review" ||
      u.state === "failed" ||
      u.state === "unsorted"
  );
  const overview = latestSummary?.sentences ?? null;
  const unresolvedLimitations = overview
    ? overview.statements.flatMap((s) =>
        s.limitations.map((lim) => ({ statement: s.text, limitation: lim }))
      )
    : [];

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
    <div id="experiment-overview" className="space-y-6">
      {/* Real workspace snapshot metrics */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium text-muted-foreground">Samples</p>
            <p className="font-scientific mt-1 text-2xl font-semibold text-foreground">
              {samplesCount}
            </p>
            <p className="font-scientific text-xs text-muted-foreground">
              {measurementsCount} active measurement{measurementsCount === 1 ? "" : "s"}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium text-muted-foreground">
              Confirmed results
            </p>
            <p className="font-scientific mt-1 text-2xl font-semibold text-foreground">
              {confirmedCount}
            </p>
            <p className="font-scientific text-xs text-muted-foreground">
              {sheetCounts.done} done · {sheetCounts.pending} pending
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium text-muted-foreground">
              Source files
            </p>
            <p className="font-scientific mt-1 text-2xl font-semibold text-foreground">
              {uploads.length}
            </p>
            <p className="text-xs text-muted-foreground">
              {attentionUploads.length > 0 ? (
                <button
                  type="button"
                  onClick={() => onNavigateView("files")}
                  className="font-medium text-[var(--status-pending-fg)] hover:underline"
                >
                  {attentionUploads.length} awaiting review &rarr;
                </button>
              ) : (
                "All uploads processed"
              )}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium text-muted-foreground">
              Data quality alerts
            </p>
            <p className="font-scientific mt-1 text-2xl font-semibold text-foreground">
              {sheetCounts.missing + sheetCounts.flagged}
            </p>
            <p className="font-scientific text-xs text-muted-foreground">
              {sheetCounts.missing} missing · {sheetCounts.flagged} flagged
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left column: Researcher-authoritative notes + AI draft */}
        <div className="space-y-6 lg:col-span-8">
          {/* 1. Researcher-provided authoritative information */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <UserCheck className="h-4 w-4 text-primary" />
                    <CardTitle>Researcher summary</CardTitle>
                    <Badge variant="info">Authoritative</Badge>
                  </div>
                  <CardDescription>
                    Human-authored protocol notes and experimental conclusions. Never overwritten by AI.
                  </CardDescription>
                </div>
              </div>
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

          {/* 2. AI-generated draft with verified evidence references */}
          <Card className="border-dashed bg-elevated/30">
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Bot className="h-4 w-4 text-muted-foreground" />
                    <CardTitle>AI-generated draft overview</CardTitle>
                    <Badge variant="neutral">AI draft · Verify evidence</Badge>
                    {latestSummary?.stale ? (
                      <Badge variant="warning">Outdated — data changed</Badge>
                    ) : null}
                  </div>
                  <CardDescription>
                    Synthesized from confirmed results, gaps, and uploaded files. Every factual statement must link to verifiable records.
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
                  title="No AI draft generated yet"
                  description={
                    aiEnabled
                      ? 'Click "Generate AI draft" above to synthesize verified evidence links from confirmed data and uploads.'
                      : "All sheet, upload, and manual workflows remain fully functional with AI turned off."
                  }
                />
              )}
            </CardContent>
          </Card>

          {/* 3. Unresolved / ambiguous information */}
          {(unresolvedLimitations.length > 0 ||
            attentionUploads.length > 0 ||
            sheetCounts.missing > 0 ||
            sheetCounts.flagged > 0) ? (
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-[var(--status-pending-fg)]" />
                  <CardTitle>Unresolved &amp; attention items</CardTitle>
                </div>
                <CardDescription>
                  Open gaps, flagged readings, unreviewed uploads, or AI caveats requiring researcher verification.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                {sheetCounts.missing > 0 || sheetCounts.flagged > 0 ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-elevated/50 px-3 py-2.5">
                    <span className="text-xs text-foreground">
                      Data sheet has{" "}
                      <strong className="font-scientific">{sheetCounts.missing}</strong>{" "}
                      missing overdue cell(s) and{" "}
                      <strong className="font-scientific">{sheetCounts.flagged}</strong>{" "}
                      flagged result(s).
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => onNavigateView("data")}
                    >
                      Inspect in Data
                    </Button>
                  </div>
                ) : null}

                {attentionUploads.length > 0 ? (
                  <div className="space-y-1.5">
                    {attentionUploads.map((u) => (
                      <div
                        key={u.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                          <span className="truncate font-medium text-foreground">
                            {u.filename}
                          </span>
                          <Badge variant="warning">{u.state}</Badge>
                        </div>
                        <Link
                          href={`/review/${u.id}`}
                          className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                        >
                          <span>Review</span>
                          <ArrowUpRight className="h-3 w-3" />
                        </Link>
                      </div>
                    ))}
                  </div>
                ) : null}

                {unresolvedLimitations.length > 0 ? (
                  <ul className="space-y-1.5 text-xs text-muted-foreground">
                    {unresolvedLimitations.map((item, i) => (
                      <li
                        key={i}
                        className="rounded border border-border bg-elevated/30 px-3 py-2"
                      >
                        {item.limitation}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </CardContent>
            </Card>
          ) : null}
        </div>

        {/* Right column: Confirmed data breakdown, Expectations, Files, Audit */}
        <div className="space-y-6 lg:col-span-4">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <CardTitle>Data sheet summary</CardTitle>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => onNavigateView("data")}
                >
                  <span>Open sheet</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </div>
              <CardDescription>
                Authoritative cell statuses computed from samples and expectations.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2 text-xs">
                {(
                  [
                    "done",
                    "pending",
                    "missing",
                    "flagged",
                    "not_needed",
                    "blank",
                  ] as CellStatus[]
                ).map((st) => (
                  <div
                    key={st}
                    className="flex items-center justify-between rounded-md border border-border bg-elevated/30 px-2.5 py-2"
                  >
                    <StatusBadge status={st} />
                    <span className="font-scientific font-semibold text-foreground">
                      {sheetCounts[st]}
                    </span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Settings2 className="h-4 w-4 text-muted-foreground" />
                  <CardTitle>Expectations ({expectations.length})</CardTitle>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => onNavigateView("configure")}
                >
                  <span>Configure</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {expectations.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No expectations configured. Empty sheet cells stay blank instead of turning overdue.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {expectations.map((ex) => {
                    const meas = measMap.get(ex.measurement_id);
                    return (
                      <Badge
                        key={ex.id}
                        variant={ex.needed ? "secondary" : "neutral"}
                        className="font-scientific"
                      >
                        {meas?.name ?? "Measurement"} ·{" "}
                        {ex.sample_id ? "sample" : "all"} ·{" "}
                        {ex.needed ? "expected" : "not needed"}
                      </Badge>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <History className="h-4 w-4 text-muted-foreground" />
                  <CardTitle>Recent audit activity</CardTitle>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => onNavigateView("configure", "#experiment-audit")}
                >
                  <span>Full audit</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {auditLogs.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No audit trigger entries for this experiment yet.
                </p>
              ) : (
                <div className="divide-y divide-border">
                  {auditLogs.slice(0, 5).map((row) => {
                    const op =
                      !row.old && row.new
                        ? "INSERT"
                        : row.old && !row.new
                          ? "DELETE"
                          : "UPDATE";
                    const actor = row.user_id
                      ? profileMap.get(row.user_id) ?? row.user_id.slice(0, 8)
                      : "System";
                    return (
                      <div
                        key={row.id}
                        className="flex items-center justify-between gap-2 py-2 text-xs first:pt-0 last:pb-0"
                      >
                        <div className="min-w-0">
                          <span className="font-medium text-foreground">{actor}</span>{" "}
                          <span className="text-muted-foreground">
                            {op.toLowerCase()} on{" "}
                            <span className="font-scientific">
                              {row.table_name ?? "record"}
                            </span>
                          </span>
                        </div>
                        <span className="font-scientific shrink-0 text-[11px] text-muted-foreground">
                          {formatIst(row.at)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
