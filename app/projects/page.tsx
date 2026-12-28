import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentProfile, listProjects } from "@/lib/db/queries";
import { formatIst } from "@/lib/domain/time";
import { AppShell } from "@/components/layout/app-shell";
import { CreateProjectForm } from "@/components/projects/create-project-form";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default async function ProjectsPage() {
  const session = await getCurrentProfile();
  if (!session) {
    redirect("/login");
  }

  const projects = await listProjects();
  const userName = session.profile?.name ?? session.email ?? session.userId;
  const userRole = session.profile?.role ?? "member";

  return (
    <AppShell
      userName={userName}
      userRole={userRole}
      activeNav="projects"
      breadcrumbs={[{ label: "Projects" }]}
    >
      <div className="space-y-6">
        <div className="border-b pb-4">
          <h1 className="text-2xl font-semibold tracking-tight">Projects</h1>
          <p className="text-sm text-muted-foreground">
            Wet-lab study workspaces and experiments
          </p>
        </div>

        <CreateProjectForm />

        {projects.length === 0 ? (
          <Card>
            <CardHeader>
              <CardTitle>No projects yet</CardTitle>
              <CardDescription>Create a project above to get started.</CardDescription>
            </CardHeader>
          </Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {projects.map((project) => (
              <Link key={project.id} href={`/projects/${project.id}`}>
                <Card className="h-full transition-colors hover:bg-muted/40">
                  <CardHeader>
                    <CardTitle>{project.name}</CardTitle>
                    {project.description ? (
                      <CardDescription>{project.description}</CardDescription>
                    ) : null}
                  </CardHeader>
                  <CardContent>
                    <span className="text-xs text-muted-foreground">
                      Created {formatIst(project.created_at)}
                    </span>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
