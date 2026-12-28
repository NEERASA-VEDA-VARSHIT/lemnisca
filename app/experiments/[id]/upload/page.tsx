import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/db/queries";

export default async function ExperimentUploadPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getCurrentProfile();
  if (!session) redirect("/login");
  const { id } = await params;

  return (
    <main className="mx-auto max-w-4xl p-6">
      <h1 className="text-xl font-semibold">Upload to Experiment {id}</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        File drop and paste entry will be built in Phases 2 and 4.
      </p>
    </main>
  );
}
