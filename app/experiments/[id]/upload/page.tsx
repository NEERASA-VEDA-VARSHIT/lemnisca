import { notFound, redirect } from "next/navigation";
import { getCurrentProfile, getExperimentDetail } from "@/lib/db/queries";
import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { FileUploadPanel } from "@/components/upload/file-upload-panel";
import { ManualAndPasteEntry } from "@/components/upload/manual-and-paste-entry";
import { UploadList } from "@/components/upload/upload-list";

export default async function ExperimentUploadPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getCurrentProfile();
  if (!session) redirect("/login");

  const { id } = await params;
  const { experiment, project, samples, measurements, uploads } =
    await getExperimentDetail(id);
  if (!experiment) notFound();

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
        { label: experiment.code, href: `/experiments/${experiment.id}` },
        { label: "Upload & entry" },
      ]}
    >
      <div className="space-y-6">
        <header className="border-b pb-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">{experiment.code}</Badge>
            <h1 className="text-2xl font-semibold tracking-tight">
              Upload &amp; enter results — {experiment.name}
            </h1>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Upload files directly to private Storage (5 MB max) or enter values manually/by paste.
          </p>
        </header>

        <FileUploadPanel experimentId={experiment.id} />

        <UploadList uploads={uploads} />

        <ManualAndPasteEntry
          experimentId={experiment.id}
          samples={samples}
          measurements={measurements}
        />
      </div>
    </AppShell>
  );
}
