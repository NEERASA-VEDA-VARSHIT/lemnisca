"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Download,
  FileSpreadsheet,
  FolderOpen,
  LayoutDashboard,
  MessageSquare,
  Settings2,
  Table2,
  Upload,
} from "lucide-react";
import type {
  AuditLogRow,
  ExpectationRow,
  Experiment,
  Measurement,
  Profile,
  Project,
  ResultRow,
  Sample,
  SummaryRow,
  UploadRow,
  UserRole,
} from "@/lib/db/types";
import type { ExperimentSheet } from "@/lib/domain/sheet";
import { formatIst } from "@/lib/domain/time";
import {
  normalizeWorkspaceView,
  type ExperimentWorkspaceView,
} from "@/lib/domain/workspace";
import { ExperimentChart } from "@/components/chart/experiment-chart";
import { ExperimentSetup } from "@/components/experiments/experiment-setup";
import { AuditHistory } from "@/components/sheet/audit-history";
import { CompactAiOverview } from "@/components/sheet/compact-ai-overview";
import {
  ExperimentComments,
  type ExperimentCommentItem,
} from "@/components/sheet/experiment-comments";
import { ExperimentOverview } from "@/components/sheet/experiment-overview";
import { ExperimentSheetView } from "@/components/sheet/experiment-sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { UploadList } from "@/components/upload/upload-list";
import { cn } from "@/lib/utils";

export function ExperimentWorkspace({
  initialView,
  experiment,
  project,
  samples,
  measurements,
  results,
  expectations,
  uploads,
  comments,
  latestSummary,
  profiles,
  auditLogs,
  sheet,
  aiEnabled,
  currentUserId,
  userRole,
}: {
  initialView: ExperimentWorkspaceView;
  experiment: Experiment;
  project: Project | null;
  samples: Sample[];
  measurements: Measurement[];
  results: ResultRow[];
  expectations: ExpectationRow[];
  uploads: UploadRow[];
  comments: ExperimentCommentItem[];
  latestSummary: SummaryRow | null;
  profiles: Profile[];
  auditLogs: AuditLogRow[];
  sheet: ExperimentSheet;
  aiEnabled: boolean;
  currentUserId: string;
  userRole: UserRole;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const urlView = searchParams.get("view");
  const activeView: ExperimentWorkspaceView = urlView
    ? normalizeWorkspaceView(urlView)
    : initialView;

  const [highlightedId, setHighlightedId] = useState<string | null>(null);

  const owner = profiles.find((p) => p.id === experiment.owner_id);
  const confirmedCount = results.filter((r) => r.is_primary).length;
  const pendingUploadCount = uploads.filter(
    (u) =>
      u.state === "needs_review" ||
      u.state === "failed" ||
      u.state === "unsorted"
  ).length;

  useEffect(() => {
    if (typeof window === "undefined") return;
    const rawHash = window.location.hash.replace(/^#/, "");
    if (!rawHash) return;
    const timer = window.setTimeout(() => {
      const target = document.getElementById(rawHash);
      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "center" });
        setHighlightedId(rawHash);
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [activeView]);

  const navigateToView = useCallback(
    (view: ExperimentWorkspaceView, hash?: string) => {
      const cleanHash = hash ? (hash.startsWith("#") ? hash : `#${hash}`) : "";
      const targetUrl = `${pathname}?view=${view}${cleanHash}`;
      router.push(targetUrl, { scroll: !cleanHash });
      if (cleanHash) {
        const elementId = cleanHash.slice(1);
        window.setTimeout(() => {
          const el = document.getElementById(elementId);
          if (el) {
            el.scrollIntoView({ behavior: "smooth", block: "center" });
            setHighlightedId(elementId);
          }
        }, 80);
      }
    },
    [pathname, router]
  );

  const handleAnchorJump = useCallback(
    (href: string) => {
      if (
        href.startsWith("#cell-") ||
        href.startsWith("#sample-") ||
        href === "#experiment-sheet"
      ) {
        navigateToView("data", href);
        return;
      }
      if (href === "#comments") {
        navigateToView("discussion");
        return;
      }
      if (href === "#experiment-audit" || href === "#experiment-setup") {
        navigateToView("configure", href);
        return;
      }
      if (href === "#experiment-overview") {
        navigateToView("overview");
      }
    },
    [navigateToView]
  );

  const tabs: Array<{
    id: Exclude<ExperimentWorkspaceView, "configure">;
    label: string;
    count?: string;
    icon: React.ReactNode;
  }> = [
    {
      id: "data",
      label: "Data",
      count: `${samples.length}`,
      icon: <Table2 className="h-4 w-4 shrink-0" />,
    },
    {
      id: "overview",
      label: "Overview",
      icon: <LayoutDashboard className="h-4 w-4 shrink-0" />,
    },
    {
      id: "files",
      label: "Files",
      count: `${uploads.length}`,
      icon: <FolderOpen className="h-4 w-4 shrink-0" />,
    },
    {
      id: "discussion",
      label: "Discussion",
      count: `${comments.length}`,
      icon: <MessageSquare className="h-4 w-4 shrink-0" />,
    },
  ];

  const isConfiguring = activeView === "configure";

  return (
    <div className="space-y-6">
      {/* Persistent Experiment Identity */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {project ? (
            <Link
              href={`/projects/${project.id}`}
              className="inline-flex items-center gap-1.5 font-medium transition-colors hover:text-foreground"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{project.name}</span>
            </Link>
          ) : (
            <Link
              href="/projects"
              className="inline-flex items-center gap-1.5 font-medium transition-colors hover:text-foreground"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>All projects</span>
            </Link>
          )}
        </div>

        <PageHeader
          title={experiment.name}
          badge={
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant="outline" className="font-scientific text-xs">
                {experiment.code}
              </Badge>
              {sheet.counts.flagged > 0 ? (
                <Badge variant="danger" className="font-scientific">
                  {sheet.counts.flagged} flagged
                </Badge>
              ) : null}
              {sheet.counts.missing > 0 ? (
                <Badge variant="danger" className="font-scientific">
                  {sheet.counts.missing} missing
                </Badge>
              ) : null}
              {pendingUploadCount > 0 ? (
                <Badge variant="warning" className="font-scientific">
                  {pendingUploadCount} upload{pendingUploadCount === 1 ? "" : "s"} to review
                </Badge>
              ) : null}
              {sheet.counts.flagged === 0 &&
              sheet.counts.missing === 0 &&
              pendingUploadCount === 0 ? (
                <Badge variant="success">On track</Badge>
              ) : null}
            </div>
          }
          meta={
            <div className="font-scientific flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>Owner: {owner?.name ?? "Unassigned"}</span>
              <span>&middot;</span>
              <span>Created {formatIst(experiment.created_at)}</span>
              <span>&middot;</span>
              <span>{samples.length} samples</span>
              <span>&middot;</span>
              <span>{confirmedCount} confirmed results</span>
            </div>
          }
          actions={
            <>
              <Button asChild variant="outline" size="sm">
                <a href={`/api/experiments/${experiment.id}/export?format=xlsx`}>
                  <FileSpreadsheet className="h-4 w-4" />
                  <span>Export .xlsx</span>
                </a>
              </Button>
              <Button asChild variant="outline" size="sm">
                <a href={`/api/experiments/${experiment.id}/export?format=csv`}>
                  <Download className="h-4 w-4" />
                  <span>Export CSV</span>
                </a>
              </Button>
              <Button
                asChild
                variant={isConfiguring ? "secondary" : "outline"}
                size="sm"
              >
                <Link
                  href={
                    isConfiguring
                      ? `${pathname}?view=data`
                      : `${pathname}?view=configure`
                  }
                  scroll={false}
                >
                  <Settings2 className="h-4 w-4" />
                  <span>{isConfiguring ? "Back to Data" : "Configure"}</span>
                </Link>
              </Button>
              <Button asChild size="sm">
                <Link href={`/experiments/${experiment.id}/upload`}>
                  <Upload className="h-4 w-4" />
                  <span>Upload / Enter Results</span>
                </Link>
              </Button>
            </>
          }
        />

        {/* URL-backed main viewer tab bar */}
        <div className="border-b border-border">
          <nav
            role="tablist"
            aria-label="Experiment workspace views"
            className="-mb-px flex items-center gap-1 overflow-x-auto pb-0.5"
          >
            {tabs.map((tab) => {
              const isActive = activeView === tab.id;
              return (
                <Link
                  key={tab.id}
                  href={`${pathname}?view=${tab.id}`}
                  scroll={false}
                  role="tab"
                  aria-selected={isActive}
                  className={cn(
                    "inline-flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    isActive
                      ? "border-primary text-primary"
                      : "border-transparent text-muted-foreground hover:border-border hover:text-foreground"
                  )}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                  {tab.count !== undefined ? (
                    <span
                      className={cn(
                        "font-scientific rounded-full px-1.5 py-0.5 text-[11px] leading-none",
                        isActive
                          ? "bg-primary/15 text-primary"
                          : "bg-elevated text-muted-foreground"
                      )}
                    >
                      {tab.count}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </nav>
        </div>
      </div>

      {/* Active view content */}
      <div role="tabpanel" aria-label={`${activeView} workspace view`}>
        {activeView === "data" ? (
          <div className="space-y-4">
            <CompactAiOverview
              latestSummary={latestSummary}
              onViewEvidence={() => navigateToView("overview")}
            />
            <ExperimentSheetView
              experimentId={experiment.id}
              sheet={sheet}
              profiles={profiles}
              uploads={uploads}
              highlightedId={highlightedId}
            />
            <ExperimentChart
              samples={samples}
              measurements={measurements}
              results={results}
            />
          </div>
        ) : null}

        {activeView === "overview" ? (
          <ExperimentOverview
            experimentId={experiment.id}
            humanSummary={experiment.human_summary}
            latestSummary={latestSummary}
            uploads={uploads}
            samplesCount={samples.length}
            measurementsCount={measurements.length}
            confirmedCount={confirmedCount}
            sheetCounts={sheet.counts}
            expectations={expectations}
            measurements={measurements}
            auditLogs={auditLogs}
            profiles={profiles}
            samples={samples}
            results={results}
            aiEnabled={aiEnabled}
            onNavigateView={navigateToView}
            onAnchorJump={handleAnchorJump}
          />
        ) : null}

        {activeView === "files" ? (
          <UploadList
            experimentId={experiment.id}
            uploads={uploads}
            profiles={profiles}
          />
        ) : null}

        {activeView === "discussion" ? (
          <ExperimentComments
            experimentId={experiment.id}
            comments={comments}
            profiles={profiles}
            results={results}
            samples={samples}
            measurements={measurements}
            currentUserId={currentUserId}
            isAdmin={userRole === "admin"}
            onAnchorJump={handleAnchorJump}
          />
        ) : null}

        {activeView === "configure" ? (
          <div className="space-y-6">
            <ExperimentSetup
              experimentId={experiment.id}
              ownerName={owner?.name ?? "Unassigned"}
              samples={samples}
              measurements={measurements}
              expectations={expectations}
              profiles={profiles}
              userRole={userRole}
            />
            <AuditHistory
              logs={auditLogs}
              profiles={profiles}
              experiment={experiment}
              samples={samples}
              measurements={measurements}
              uploads={uploads}
              results={results}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}
