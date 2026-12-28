import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getCurrentProfile, getProjectDetail } from "@/lib/db/queries";
import { formatIst } from "@/lib/domain/time";
import { AppShell } from "@/components/layout/app-shell";
import { CreateExperimentForm } from "@/components/projects/create-experiment-form";
import { ExperimentsBrowser } from "@/components/projects/experiments-browser";
import { Badge } from "@/components/ui/badge";

export default async function ProjectDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getCurrentProfile();
  if (!session) redirect("/login");

  const { id } = await params;
  const { project, experiments, profiles, statsByExperiment } =
    await getProjectDetail(id);
  if (!project) notFound();

  const userName = session.profile?.name ?? session.email ?? session.userId;
  const userRole = session.profile?.role ?? "member";
  const creatorName = project.created_by
    ? profiles.find((p) => p.id === project.created_by)?.name ?? null
    : null;

  return (
    <AppShell
      userName={userName}
      userRole={userRole}
      activeNav="projects"
      currentProject={{ id: project.id, name: project.name }}
      breadcrumbs={[
        { label: "Projects", href: "/projects" },
        { label: project.name },
      ]}
    >
      <div className="space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b pb-4">
          <div className="space-y-1.5">
            <Link
              href="/projects"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>All projects</span>
            </Link>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-semibold tracking-tight">
                {project.name}
              </h1>
              <Badge variant="secondary" className="tabular-nums">
                {experiments.length} experiment{experiments.length === 1 ? "" : "s"}
              </Badge>
            </div>
            {project.description ? (
              <p className="max-w-2xl text-sm text-muted-foreground">
                {project.description}
              </p>
            ) : null}
            <p className="text-xs tabular-nums text-muted-foreground">
              {creatorName ? `Created by ${creatorName} · ` : "Created "}
              {formatIst(project.created_at)}
            </p>
          </div>

          <CreateExperimentForm
            projectId={project.id}
            profiles={profiles}
            currentUserId={session.userId}
          />
        </header>

        <ExperimentsBrowser
          experiments={experiments}
          profiles={profiles}
          statsByExperiment={statsByExperiment}
        />
      </div>
    </AppShell>
  );
}
