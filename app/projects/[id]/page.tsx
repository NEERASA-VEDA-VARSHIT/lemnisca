import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentProfile, getProjectDetail } from "@/lib/db/queries";
import { formatIst } from "@/lib/domain/time";
import { AppShell } from "@/components/layout/app-shell";
import { CreateExperimentForm } from "@/components/projects/create-experiment-form";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default async function ProjectDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getCurrentProfile();
  if (!session) redirect("/login");

  const { id } = await params;
  const { project, experiments, profiles } = await getProjectDetail(id);
  if (!project) notFound();

  const userName = session.profile?.name ?? session.email ?? session.userId;
  const userRole = session.profile?.role ?? "member";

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
        <header className="border-b pb-4">
          <h1 className="text-2xl font-semibold tracking-tight">
            {project.name}
          </h1>
          {project.description ? (
            <p className="mt-1 text-sm text-muted-foreground">{project.description}</p>
          ) : null}
        </header>

        <CreateExperimentForm
          projectId={project.id}
          profiles={profiles}
          currentUserId={session.userId}
        />

        {experiments.length === 0 ? (
          <Card>
            <CardHeader>
              <CardTitle>No experiments yet</CardTitle>
              <CardDescription>Create an experiment above.</CardDescription>
            </CardHeader>
          </Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {experiments.map((exp) => {
              const owner = profiles.find((p) => p.id === exp.owner_id);
              return (
                <Link key={exp.id} href={`/experiments/${exp.id}`}>
                  <Card className="h-full transition-colors hover:bg-muted/40">
                    <CardHeader>
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant="outline">{exp.code}</Badge>
                        <span className="text-xs text-muted-foreground">
                          {formatIst(exp.created_at)}
                        </span>
                      </div>
                      <CardTitle className="pt-1">{exp.name}</CardTitle>
                      {exp.human_summary ? (
                        <CardDescription>{exp.human_summary}</CardDescription>
                      ) : null}
                    </CardHeader>
                    <CardContent>
                      <span className="text-xs text-muted-foreground">
                        Owner: {owner?.name ?? "Unassigned"}
                      </span>
                    </CardContent>
                  </Card>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
