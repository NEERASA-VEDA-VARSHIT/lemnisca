import { redirect } from "next/navigation";
import { getCurrentProfile, listProjectsWithCounts } from "@/lib/db/queries";
import { AppShell } from "@/components/layout/app-shell";
import { CreateProjectForm } from "@/components/projects/create-project-form";
import { ProjectsBrowser } from "@/components/projects/projects-browser";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/ui/page-header";

export default async function ProjectsPage() {
  const session = await getCurrentProfile();
  if (!session) {
    redirect("/login");
  }

  const {
    projects,
    profiles,
    experimentCountByProject,
    projectSummaryById,
    profileNameById,
  } = await listProjectsWithCounts();
  const userName = session.profile?.name ?? session.email ?? session.userId;
  const userRole = session.profile?.role ?? "member";

  return (
    <AppShell
      userName={userName}
      userRole={userRole}
      activeNav="projects"
      breadcrumbs={[
        { label: "Dashboard", href: "/" },
        { label: "Projects" },
      ]}
    >
      <div className="space-y-6">
        <PageHeader
          title="Projects"
          badge={
            <Badge variant="secondary" className="font-scientific">
              {projects.length} workspace{projects.length === 1 ? "" : "s"}
            </Badge>
          }
          description="Wet-lab study workspaces, experiment runs, and traceable data sheets."
          actions={<CreateProjectForm />}
        />

        <ProjectsBrowser
          projects={projects}
          profiles={profiles}
          experimentCountByProject={experimentCountByProject}
          projectSummaryById={projectSummaryById}
          profileNameById={profileNameById}
        />
      </div>
    </AppShell>
  );
}
