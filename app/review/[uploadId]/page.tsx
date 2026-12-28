import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentProfile, getUploadReviewData } from "@/lib/db/queries";
import { Badge } from "@/components/ui/badge";
import { ReviewPanel } from "@/components/review/review-panel";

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

  return (
    <main className="mx-auto max-w-7xl space-y-6 p-6">
      <header className="border-b pb-4">
        <Link
          href={`/experiments/${upload.experiment_id}`}
          className="text-xs text-muted-foreground underline underline-offset-4"
        >
          &larr; Back to {experiment?.code ?? "experiment"}
        </Link>
        <div className="mt-1 flex items-center gap-2">
          {experiment ? <Badge variant="outline">{experiment.code}</Badge> : null}
          <h1 className="text-2xl font-semibold tracking-tight">
            Review upload: {upload.filename}
          </h1>
        </div>
      </header>

      <ReviewPanel
        upload={upload}
        samples={samples}
        measurements={measurements}
        suggestion={suggestion}
        confirmedResults={confirmedResults}
        duplicateUploads={duplicateUploads}
        previewUrl={previewUrl}
        aiEnabled={aiEnabled}
      />
    </main>
  );
}
