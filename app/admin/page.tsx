import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentProfile, listAdminData } from "@/lib/db/queries";
import { AdminPanel } from "@/components/admin/admin-panel";

export default async function AdminPage() {
  const session = await getCurrentProfile();
  if (!session) redirect("/login");

  if (session.profile?.role !== "admin") {
    return (
      <main className="mx-auto max-w-4xl space-y-4 p-6">
        <Link
          href="/projects"
          className="text-xs text-muted-foreground underline underline-offset-4"
        >
          &larr; Back to projects
        </Link>
        <h1 className="text-xl font-semibold">Admin</h1>
        <p className="text-sm text-destructive">
          Access denied. Admin role required.
        </p>
      </main>
    );
  }

  const { measurements, profiles } = await listAdminData();

  return (
    <main className="mx-auto max-w-5xl space-y-6 p-6">
      <header className="border-b pb-4">
        <Link
          href="/projects"
          className="text-xs text-muted-foreground underline underline-offset-4"
        >
          &larr; Projects
        </Link>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">Admin</h1>
        <p className="text-sm text-muted-foreground">
          Manage measurements (stored as data, no code changes needed) and lab member roles.
        </p>
      </header>

      <AdminPanel measurements={measurements} profiles={profiles} />
    </main>
  );
}
