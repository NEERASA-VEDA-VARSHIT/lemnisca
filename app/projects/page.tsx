import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentProfile, listProjects } from "@/lib/db/queries";
import { formatIst } from "@/lib/domain/time";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { CreateProjectForm } from "@/components/projects/create-project-form";

export default async function ProjectsPage() {
  const session = await getCurrentProfile();
  if (!session) {
    redirect("/login");
  }

  const projects = await listProjects();

  return (
    <main className="mx-auto max-w-5xl space-y-6 p-6">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b pb-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Projects</h1>
          <p className="text-sm text-muted-foreground">
            Signed in as {session.profile?.name ?? session.email ?? session.userId}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Badge variant="secondary">
            {session.profile?.role ?? "member"}
          </Badge>
          {session.profile?.role === "admin" ? (
            <Link
              href="/admin"
              className="text-sm font-medium underline underline-offset-4"
            >
              Admin
            </Link>
          ) : null}
          <SignOutButton />
        </div>
      </header>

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
    </main>
  );
}
