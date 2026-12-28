import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/db/queries";

export default async function AdminPage() {
  const session = await getCurrentProfile();
  if (!session) redirect("/login");

  if (session.profile?.role !== "admin") {
    return (
      <main className="mx-auto max-w-4xl p-6">
        <h1 className="text-xl font-semibold">Admin</h1>
        <p className="mt-2 text-sm text-destructive">
          Access denied. Admin role required.
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-4xl p-6">
      <h1 className="text-xl font-semibold">Admin</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Members, measurements, and default contacts management will be built in Phases 2–3.
      </p>
    </main>
  );
}
