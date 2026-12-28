import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentProfile, listProjects } from "@/lib/db/queries";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { SignOutButton } from "@/components/auth/sign-out-button";

export default async function ProjectsPage() {
  const session = await getCurrentProfile();
  if (!session) {
    redirect("/login");
  }

  let projects: Awaited<ReturnType<typeof listProjects>> = [];
  let loadError: string | null = null;

  try {
    projects = await listProjects();
  } catch (err) {
    loadError =
      err instanceof Error
        ? err.message
        : "Could not load projects (check that migrations are applied).";
  }

  return (
    <main className="mx-auto max-w-4xl space-y-6 p-6">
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

      {loadError ? (
        <Card>
          <CardHeader>
            <CardTitle>Database setup pending</CardTitle>
            <CardDescription>{loadError}</CardDescription>
          </CardHeader>
        </Card>
      ) : projects.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>No projects yet</CardTitle>
            <CardDescription>
              Run the seed script or create your first project in Phase 2.
            </CardDescription>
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
                    View experiments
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
