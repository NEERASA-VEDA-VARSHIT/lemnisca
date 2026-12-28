import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/db/queries";

export default async function ReviewUploadPage({
  params,
}: {
  params: Promise<{ uploadId: string }>;
}) {
  const session = await getCurrentProfile();
  if (!session) redirect("/login");
  const { uploadId } = await params;

  return (
    <main className="mx-auto max-w-4xl p-6">
      <h1 className="text-xl font-semibold">Review Upload {uploadId}</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Original beside suggestions will be built in Phase 5.
      </p>
    </main>
  );
}
