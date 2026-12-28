import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentProfile, getExperimentDetail } from "@/lib/db/queries";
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
  const { experiment, samples, measurements, uploads } =
    await getExperimentDetail(id);
  if (!experiment) notFound();

  return (
    <main className="mx-auto max-w-5xl space-y-6 p-6">
      <header className="border-b pb-4">
        <Link
          href={`/experiments/${experiment.id}`}
          className="text-xs text-muted-foreground underline underline-offset-4"
        >
          &larr; Back to {experiment.code}
        </Link>
        <div className="mt-1 flex items-center gap-2">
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
    </main>
  );
}
