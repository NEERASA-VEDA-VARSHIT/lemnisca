import { redirect } from "next/navigation";
import { getCurrentProfile, listProjectsWithCounts } from "@/lib/db/queries";
import { AppShell } from "@/components/layout/app-shell";
import { CreateProjectForm } from "@/components/projects/create-project-form";
import { ProjectsBrowser } from "@/components/projects/projects-browser";

export default async function ProjectsPage() {
  const session = await getCurrentProfile();
  if (!session) {
    redirect("/login");
  }

  const { projects, experimentCountByProject, profileNameById } =
    await listProjectsWithCounts();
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
        <header className="flex flex-wrap items-start justify-between gap-4 border-b pb-4">
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight">Projects</h1>
            <p className="text-sm text-muted-foreground">
              Wet-lab study workspaces, experiment runs, and traceable data sheets.
            </p>
          </div>
          <CreateProjectForm />
        </header>

        <ProjectsBrowser
          projects={projects}
          experimentCountByProject={experimentCountByProject}
          profileNameById={profileNameById}
        />
      </div>
    </AppShell>
  );
}
