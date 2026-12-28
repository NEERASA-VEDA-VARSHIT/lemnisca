import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentProfile, getExperimentDetail } from "@/lib/db/queries";
import { Badge } from "@/components/ui/badge";
import { ManualAndPasteEntry } from "@/components/upload/manual-and-paste-entry";

export default async function ExperimentUploadPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getCurrentProfile();
  if (!session) redirect("/login");

  const { id } = await params;
  const { experiment, samples, measurements } = await getExperimentDetail(id);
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
            Enter results — {experiment.name}
          </h1>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          Manual and pasted spreadsheet entry work offline from AI. File uploads arrive in Phase 4.
        </p>
      </header>

      <ManualAndPasteEntry
        experimentId={experiment.id}
        samples={samples}
        measurements={measurements}
      />
    </main>
  );
}
