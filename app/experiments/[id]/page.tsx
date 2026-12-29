import { notFound, redirect } from "next/navigation";
import { getCurrentProfile, getExperimentDetail } from "@/lib/db/queries";
import { buildSheet } from "@/lib/domain/sheet";
import {
  ExperimentWorkspace,
} from "@/components/experiments/experiment-workspace";
import { normalizeWorkspaceView } from "@/lib/domain/workspace";
import { AppShell } from "@/components/layout/app-shell";

export default async function ExperimentDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  const session = await getCurrentProfile();
  if (!session) redirect("/login");

  const [{ id }, resolvedSearchParams] = await Promise.all([params, searchParams]);
  const initialView = normalizeWorkspaceView(resolvedSearchParams.view);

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

  const sheet = buildSheet({
    experiment,
    samples,
    measurements,
    results,
    expectations,
    profiles,
    now: new Date(),
  });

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
        { label: "Dashboard", href: "/" },
        { label: "Projects", href: "/projects" },
        ...(project
          ? [{ label: project.name, href: `/projects/${project.id}` }]
          : []),
        { label: experiment.code },
      ]}
    >
      <ExperimentWorkspace
        initialView={initialView}
        experiment={experiment}
        project={project}
        samples={samples}
        measurements={measurements}
        results={results}
        expectations={expectations}
        uploads={uploads}
        comments={comments}
        latestSummary={latestSummary}
        profiles={profiles}
        auditLogs={auditLogs}
        sheet={sheet}
        aiEnabled={aiEnabled}
        currentUserId={session.userId}
        userRole={userRole}
      />
    </AppShell>
  );
}
