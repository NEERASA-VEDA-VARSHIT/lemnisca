import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getCurrentProfile, getProjectDetail } from "@/lib/db/queries";
import { formatIst } from "@/lib/domain/time";
import { AppShell } from "@/components/layout/app-shell";
import { CreateExperimentForm } from "@/components/projects/create-experiment-form";
import { ExperimentsBrowser } from "@/components/projects/experiments-browser";
import { ProjectAiOverview } from "@/components/projects/project-ai-overview";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";

export default async function ProjectDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getCurrentProfile();
  if (!session) redirect("/login");

  const { id } = await params;
  const {
    project,
    experiments,
    profiles,
    statsByExperiment,
    latestSummaryByExperiment,
    aiEnabled,
  } = await getProjectDetail(id);
  if (!project) notFound();

  const userName = session.profile?.name ?? session.email ?? session.userId;
  const userRole = session.profile?.role ?? "member";
  const creatorName = project.created_by
    ? profiles.find((p) => p.id === project.created_by)?.name ?? null
    : null;

  let totalSamples = 0;
  let totalUploads = 0;
  let totalPendingReviews = 0;
  for (const exp of experiments) {
    const stat = statsByExperiment[exp.id];
    if (stat) {
      totalSamples += stat.sampleCount;
      totalUploads += stat.uploadCount;
      totalPendingReviews += stat.pendingReviewCount;
    }
  }

  return (
    <AppShell
      userName={userName}
      userRole={userRole}
      activeNav="projects"
      currentProject={{ id: project.id, name: project.name }}
      breadcrumbs={[
        { label: "Dashboard", href: "/" },
        { label: "Projects", href: "/projects" },
        { label: project.name },
      ]}
    >
      <div className="space-y-6">
        <div className="space-y-2">
          <Link
            href="/projects"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>All projects</span>
          </Link>

          <PageHeader
            title={project.name}
            badge={
              <Badge variant="secondary" className="font-scientific">
                {experiments.length} experiment{experiments.length === 1 ? "" : "s"}
              </Badge>
            }
            description={project.description || undefined}
            meta={
              <span className="font-scientific">
                {creatorName ? `Created by ${creatorName} · ` : "Created "}
                {formatIst(project.created_at)}
              </span>
            }
            actions={
              <CreateExperimentForm
                projectId={project.id}
                profiles={profiles}
                currentUserId={session.userId}
              />
            }
          />
        </div>

        {/* Real project-level counts */}
        <section aria-label="Project metrics">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-medium text-muted-foreground">
                  Experiments
                </p>
                <p className="font-scientific mt-1 text-xl font-semibold text-foreground">
                  {experiments.length}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-medium text-muted-foreground">
                  Samples
                </p>
                <p className="font-scientific mt-1 text-xl font-semibold text-foreground">
                  {totalSamples}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-medium text-muted-foreground">
                  Source files
                </p>
                <p className="font-scientific mt-1 text-xl font-semibold text-foreground">
                  {totalUploads}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-medium text-muted-foreground">
                  Uploads needing review
                </p>
                <div className="mt-1 flex items-center gap-2">
                  <p className="font-scientific text-xl font-semibold text-foreground">
                    {totalPendingReviews}
                  </p>
                  {totalPendingReviews > 0 ? (
                    <Badge variant="warning">Pending</Badge>
                  ) : (
                    <Badge variant="neutral">Clear</Badge>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        </section>

        <ProjectAiOverview
          projectId={project.id}
          experiments={experiments}
          latestSummaryByExperiment={latestSummaryByExperiment}
          aiEnabled={aiEnabled}
        />

        <ExperimentsBrowser
          experiments={experiments}
          profiles={profiles}
          statsByExperiment={statsByExperiment}
        />
      </div>
    </AppShell>
  );
}
