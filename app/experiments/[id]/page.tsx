import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentProfile, getExperimentDetail } from "@/lib/db/queries";
import { buildSheet } from "@/lib/domain/sheet";
import { formatIst } from "@/lib/domain/time";
import { ExperimentChart } from "@/components/chart/experiment-chart";
import { AddSamplesPanel } from "@/components/experiments/samples-panel";
import { AppShell } from "@/components/layout/app-shell";
import { AuditHistory } from "@/components/sheet/audit-history";
import { ExpectationDialog } from "@/components/sheet/expectation-dialog";
import { ExperimentComments } from "@/components/sheet/experiment-comments";
import { ExperimentOverview } from "@/components/sheet/experiment-overview";
import { ExperimentSheetView } from "@/components/sheet/experiment-sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { UploadList } from "@/components/upload/upload-list";

export default async function ExperimentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getCurrentProfile();
  if (!session) redirect("/login");

  const { id } = await params;
  const {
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
    aiEnabled,
  } = await getExperimentDetail(id);

  if (!experiment) notFound();

  const owner = profiles.find((p) => p.id === experiment.owner_id);
  const sheet = buildSheet({
    experiment,
    samples,
    measurements,
    results,
    expectations,
    profiles,
    now: new Date(),
  });

  const confirmedCount = results.filter((r) => r.is_primary).length;
  const userName = session.profile?.name ?? session.email ?? session.userId;
  const userRole = session.profile?.role ?? "member";

  return (
    <AppShell
      userName={userName}
      userRole={userRole}
      activeNav="experiments"
      currentProject={project ? { id: project.id, name: project.name } : null}
      currentExperiment={{
        id: experiment.id,
        code: experiment.code,
        name: experiment.name,
      }}
      breadcrumbs={[
        { label: "Projects", href: "/projects" },
        ...(project
          ? [{ label: project.name, href: `/projects/${project.id}` }]
          : []),
        { label: experiment.code },
      ]}
    >
      <div className="space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">{experiment.code}</Badge>
              <h1 className="text-2xl font-semibold tracking-tight">
                {experiment.name}
              </h1>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              Owner: {owner?.name ?? "Unassigned"} &middot; Created{" "}
              {formatIst(experiment.created_at)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline">
              <a href={`/api/experiments/${experiment.id}/export?format=xlsx`}>
                Export .xlsx
              </a>
            </Button>
            <Button asChild variant="outline">
              <a href={`/api/experiments/${experiment.id}/export?format=csv`}>
                Export CSV
              </a>
            </Button>
            <Button asChild>
              <Link href={`/experiments/${experiment.id}/upload`}>
                Upload / Enter Results
              </Link>
            </Button>
          </div>
        </header>

        <ExperimentOverview
          experimentId={experiment.id}
          humanSummary={experiment.human_summary}
          latestSummary={latestSummary}
          uploads={uploads}
          confirmedCount={confirmedCount}
          aiEnabled={aiEnabled}
        />

        <ExperimentSheetView experimentId={experiment.id} sheet={sheet} />

        <ExperimentChart
          samples={samples}
          measurements={measurements}
          results={results}
        />

        <ExperimentComments
          experimentId={experiment.id}
          comments={comments}
          profiles={profiles}
          results={results}
          samples={samples}
          measurements={measurements}
          currentUserId={session.userId}
          isAdmin={userRole === "admin"}
        />

        <UploadList uploads={uploads} />

        <ExpectationDialog
          experimentId={experiment.id}
          samples={samples}
          measurements={measurements}
          expectations={expectations}
          profiles={profiles}
        />

        <AddSamplesPanel experimentId={experiment.id} />

        <AuditHistory logs={auditLogs} profiles={profiles} />
      </div>
    </AppShell>
  );
}
