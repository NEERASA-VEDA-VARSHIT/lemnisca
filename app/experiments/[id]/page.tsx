import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/db/queries";

export default async function ExperimentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getCurrentProfile();
  if (!session) redirect("/login");
  const { id } = await params;

  return (
    <main className="mx-auto max-w-4xl p-6">
      <h1 className="text-xl font-semibold">Experiment {id}</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Sheet, chart, summary, unsorted, and files tabs will be built in Phases 2–6.
      </p>
    </main>
  );
}
