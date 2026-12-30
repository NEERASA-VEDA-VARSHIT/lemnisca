import { notFound, redirect } from "next/navigation";
import { getCurrentProfile, getUploadReviewData } from "@/lib/db/queries";
import { AppShell } from "@/components/layout/app-shell";
import { ReviewPanel } from "@/components/review/review-panel";
import { Badge } from "@/components/ui/badge";

export default async function ReviewUploadPage({
  params,
}: {
  params: Promise<{ uploadId: string }>;
}) {
  const session = await getCurrentProfile();
  if (!session) redirect("/login");

  const { uploadId } = await params;
  const {
    upload,
    experiment,
    samples,
    measurements,
    suggestion,
    confirmedResults,
    duplicateUploads,
    previewUrl,
    aiEnabled,
  } = await getUploadReviewData(uploadId);

  if (!upload) notFound();

  const userName = session.profile?.name ?? session.email ?? session.userId;
  const userRole = session.profile?.role ?? "member";

  return (
    <AppShell
      userName={userName}
      userRole={userRole}
      activeNav="experiments"
      currentExperiment={
        experiment
          ? { id: experiment.id, code: experiment.code, name: experiment.name }
          : null
      }
      breadcrumbs={[
        { label: "Projects", href: "/projects" },
        ...(experiment
          ? [{ label: experiment.code, href: `/experiments/${experiment.id}` }]
          : []),
        { label: upload.filename },
      ]}
    >
      <div className="space-y-6">
        <header className="border-b pb-4">
          <div className="flex flex-wrap items-center gap-2">
            {experiment ? <Badge variant="outline">{experiment.code}</Badge> : null}
            <h1 className="text-2xl font-semibold tracking-tight">
              Review upload: {upload.filename}
            </h1>
          </div>
        </header>

        <ReviewPanel
          key={`${upload.state}:${suggestion?.id ?? "none"}`}
          upload={upload}
          samples={samples}
          measurements={measurements}
          suggestion={suggestion}
          confirmedResults={confirmedResults}
          duplicateUploads={duplicateUploads}
          previewUrl={previewUrl}
          aiEnabled={aiEnabled}
        />
      </div>
    </AppShell>
  );
}
