import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileWarning,
  Flag,
  FlaskConical,
  FolderKanban,
  ShieldCheck,
} from "lucide-react";
import type { DashboardData } from "@/lib/db/queries";
import type { UserRole } from "@/lib/db/types";
import { formatIst } from "@/lib/domain/time";
import { CreateProjectForm } from "@/components/projects/create-project-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { SectionHeader } from "@/components/ui/section-header";

function uploadStateBadge(state: string): {
  label: string;
  variant: "warning" | "danger" | "neutral";
} {
  if (state === "needs_review") return { label: "Needs review", variant: "warning" };
  if (state === "failed") return { label: "Failed", variant: "danger" };
  if (state === "unsorted") return { label: "Unsorted", variant: "neutral" };
  return { label: state, variant: "neutral" };
}

function actionBadgeVariant(
  action: "INSERT" | "UPDATE" | "DELETE"
): "success" | "info" | "danger" {
  if (action === "INSERT") return "success";
  if (action === "DELETE") return "danger";
  return "info";
}

export function WorkspaceDashboard({
  userName,
  userRole,
  data,
}: {
  userName: string;
  userRole: UserRole;
  data: DashboardData;
}) {
  const firstName = userName.trim().split(/\s+/)[0] || userName;
  const { metrics, recentExperiments, attentionUploads, flaggedResults, recentActivity } =
    data;
  const totalAttention = attentionUploads.length + flaggedResults.length;

  return (
    <div className="space-y-8">
      <PageHeader
        title={`Welcome back, ${firstName}`}
        badge={
          <Badge variant="info" className="font-scientific uppercase tracking-wide">
            Lemnisca Workspace
          </Badge>
        }
        description="Operational view across study projects, active experiment runs, pending file reviews, and database audit events."
        actions={
          <>
            <CreateProjectForm />
            <Button variant="outline" asChild>
              <Link href="/projects">
                <FolderKanban className="h-4 w-4" />
                <span>Browse projects</span>
              </Link>
            </Button>
            {userRole === "admin" ? (
              <Button variant="ghost" asChild>
                <Link href="/admin">
                  <ShieldCheck className="h-4 w-4" />
                  <span>Admin</span>
                </Link>
              </Button>
            ) : null}
          </>
        }
      />

      {/* Database-backed workspace metrics */}
      <section aria-label="Workspace summary metrics">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                <span>Projects</span>
                <FolderKanban className="h-4 w-4 text-primary" />
              </div>
            </CardHeader>
            <CardContent className="space-y-1">
              <p className="font-scientific text-2xl font-semibold tracking-tight text-foreground">
                {metrics.projectCount}
              </p>
              <p className="text-xs text-muted-foreground">
                <Link
                  href="/projects"
                  className="hover:text-foreground hover:underline"
                >
                  View all workspaces &rarr;
                </Link>
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                <span>Experiments</span>
                <FlaskConical className="h-4 w-4 text-primary" />
              </div>
            </CardHeader>
            <CardContent className="space-y-1">
              <p className="font-scientific text-2xl font-semibold tracking-tight text-foreground">
                {metrics.experimentCount}
              </p>
              <p className="font-scientific text-xs text-muted-foreground">
                {metrics.sampleCount} total sample{metrics.sampleCount === 1 ? "" : "s"}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                <span>Pending file reviews</span>
                <FileWarning className="h-4 w-4 text-muted-foreground" />
              </div>
            </CardHeader>
            <CardContent className="space-y-1.5">
              <div className="flex items-center gap-2">
                <p className="font-scientific text-2xl font-semibold tracking-tight text-foreground">
                  {metrics.pendingUploadCount}
                </p>
                {metrics.pendingUploadCount > 0 ? (
                  <Badge variant="warning" className="font-scientific">
                    {metrics.experimentsNeedingReviewCount} run
                    {metrics.experimentsNeedingReviewCount === 1 ? "" : "s"}
                  </Badge>
                ) : (
                  <Badge variant="neutral">Clear</Badge>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                Uploads in needs_review, unsorted, or failed state
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                <span>Flagged results</span>
                <Flag className="h-4 w-4 text-muted-foreground" />
              </div>
            </CardHeader>
            <CardContent className="space-y-1.5">
              <div className="flex items-center gap-2">
                <p className="font-scientific text-2xl font-semibold tracking-tight text-foreground">
                  {metrics.flaggedResultCount}
                </p>
                {metrics.flaggedResultCount > 0 ? (
                  <Badge variant="danger">Inspect</Badge>
                ) : (
                  <Badge variant="neutral">None</Badge>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                Confirmed results marked as flagged
              </p>
            </CardContent>
          </Card>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Recent experiments */}
        <section className="space-y-4 lg:col-span-7" aria-label="Recent experiments">
          <SectionHeader
            title="Recent experiments"
            description="Ordered by latest experiment or upload activity."
            actions={
              <Button variant="ghost" size="sm" asChild>
                <Link href="/projects">
                  <span>All projects</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
            }
          />

          {recentExperiments.length === 0 ? (
            <EmptyState
              icon={<FlaskConical className="h-5 w-5" />}
              title="No experiments recorded yet"
              description="Create a project first, then add an experiment run to start tracking samples and source files."
              action={
                <Button variant="outline" asChild>
                  <Link href="/projects">Go to Projects</Link>
                </Button>
              }
            />
          ) : (
            <div className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card shadow-[var(--shadow-surface)]">
              {recentExperiments.map((exp) => (
                <div
                  key={exp.id}
                  className="flex flex-col gap-2.5 p-4 transition-colors hover:bg-elevated/50 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline" className="font-scientific">
                        {exp.code}
                      </Badge>
                      <Link
                        href={`/experiments/${exp.id}`}
                        className="truncate text-sm font-semibold text-foreground hover:text-primary hover:underline"
                      >
                        {exp.name}
                      </Link>
                      {exp.pendingReviewCount > 0 ? (
                        <Badge variant="warning" className="font-scientific">
                          {exp.pendingReviewCount} to review
                        </Badge>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
                      <Link
                        href={`/projects/${exp.projectId}`}
                        className="truncate font-medium hover:text-foreground hover:underline"
                      >
                        {exp.projectName}
                      </Link>
                      <span>&middot;</span>
                      <span>Owner: {exp.ownerName}</span>
                      <span>&middot;</span>
                      <span className="font-scientific">
                        {exp.sampleCount} samples &middot; {exp.uploadCount} files
                      </span>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center justify-between gap-3 sm:flex-col sm:items-end sm:gap-1">
                    <span className="font-scientific text-[11px] text-muted-foreground">
                      {formatIst(exp.latestActivityAt)}
                    </span>
                    <Link
                      href={`/experiments/${exp.id}`}
                      className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                    >
                      <span>Open workspace</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Attention queue + audit feed */}
        <div className="space-y-6 lg:col-span-5">
          <section className="space-y-3" aria-label="Attention required">
            <SectionHeader
              title="Attention required"
              description={
                totalAttention > 0
                  ? `${totalAttention} real item${totalAttention === 1 ? "" : "s"} needing confirmation or review.`
                  : "Pending upload reviews and flagged measurement results."
              }
            />

            {totalAttention === 0 ? (
              <EmptyState
                icon={<CheckCircle2 className="h-5 w-5 text-primary" />}
                title="All clear"
                description="No uploads are awaiting human review and no results are currently flagged."
              />
            ) : (
              <Card>
                <CardContent className="divide-y divide-border p-0">
                  {attentionUploads.map((upload) => {
                    const badge = uploadStateBadge(upload.state);
                    return (
                      <Link
                        key={upload.id}
                        href={`/review/${upload.id}`}
                        className="flex items-start justify-between gap-3 p-4 transition-colors hover:bg-elevated/50"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant="outline" className="font-scientific">
                              {upload.experimentCode}
                            </Badge>
                            <Badge variant={badge.variant}>{badge.label}</Badge>
                          </div>
                          <p className="truncate text-sm font-medium text-foreground">
                            {upload.filename}
                          </p>
                          <p className="truncate text-xs text-muted-foreground">
                            {upload.error || upload.experimentName}
                          </p>
                        </div>
                        <span className="font-scientific shrink-0 text-[11px] text-muted-foreground">
                          {formatIst(upload.createdAt)}
                        </span>
                      </Link>
                    );
                  })}

                  {flaggedResults.map((result) => (
                    <Link
                      key={result.id}
                      href={`/experiments/${result.experimentId}`}
                      className="flex items-start justify-between gap-3 p-4 transition-colors hover:bg-elevated/50"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="outline" className="font-scientific">
                            {result.experimentCode}
                          </Badge>
                          <Badge variant="danger">
                            <AlertTriangle className="h-3 w-3" />
                            <span>Flagged</span>
                          </Badge>
                        </div>
                        <p className="truncate text-sm font-medium text-foreground">
                          <span className="font-scientific">{result.sampleLabel}</span>{" "}
                          &middot; {result.measurementName}
                        </p>
                        <p className="font-scientific text-xs text-muted-foreground">
                          Value: {result.valueDisplay}
                        </p>
                      </div>
                      <span className="font-scientific shrink-0 text-[11px] text-muted-foreground">
                        {formatIst(result.createdAt)}
                      </span>
                    </Link>
                  ))}
                </CardContent>
              </Card>
            )}
          </section>

          <section className="space-y-3" aria-label="Recent activity">
            <SectionHeader
              title="Recent activity"
              description="Latest entries recorded by database audit triggers."
            />

            {recentActivity.length === 0 ? (
              <EmptyState
                icon={<Activity className="h-5 w-5" />}
                title="No audit activity yet"
                description="Creating projects, experiments, samples, uploads, or results will appear here."
              />
            ) : (
              <Card>
                <CardHeader className="sr-only">
                  <CardTitle>Audit feed</CardTitle>
                </CardHeader>
                <CardContent className="divide-y divide-border p-0">
                  {recentActivity.slice(0, 10).map((item) => (
                    <div
                      key={item.id}
                      className="flex items-start justify-between gap-3 px-4 py-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge
                            variant={actionBadgeVariant(item.action)}
                            className="font-scientific text-[10px]"
                          >
                            {item.action}
                          </Badge>
                          {item.href ? (
                            <Link
                              href={item.href}
                              className="truncate text-xs font-medium text-foreground hover:text-primary hover:underline"
                            >
                              {item.targetLabel}
                            </Link>
                          ) : (
                            <span className="truncate text-xs font-medium text-foreground">
                              {item.targetLabel}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          {item.actorName} &middot;{" "}
                          <span className="font-scientific">{item.tableName}</span>
                        </p>
                      </div>
                      <span className="font-scientific shrink-0 text-[11px] text-muted-foreground">
                        {formatIst(item.at)}
                      </span>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
