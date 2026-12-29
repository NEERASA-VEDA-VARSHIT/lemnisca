import { redirect } from "next/navigation";
import { getCurrentProfile, listAdminData } from "@/lib/db/queries";
import { AdminPanel } from "@/components/admin/admin-panel";
import { AppShell } from "@/components/layout/app-shell";

export default async function AdminPage() {
  const session = await getCurrentProfile();
  if (!session) redirect("/login");

  const userName = session.profile?.name ?? session.email ?? session.userId;
  const userRole = session.profile?.role ?? "member";

  if (userRole !== "admin") {
    return (
      <AppShell
        userName={userName}
        userRole={userRole}
        activeNav="admin"
        breadcrumbs={[{ label: "Admin" }]}
      >
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight">Admin</h1>
          <p className="text-sm text-destructive">
            Access denied. Admin role required.
          </p>
        </div>
      </AppShell>
    );
  }

  const { measurements, profiles, resultCountByMeasurement } = await listAdminData();

  return (
    <AppShell
      userName={userName}
      userRole={userRole}
      activeNav="admin"
      breadcrumbs={[
        { label: "Dashboard", href: "/" },
        { label: "Admin" },
      ]}
    >
      <div className="space-y-6">
        <header className="border-b border-border pb-4">
          <h1 className="text-2xl font-semibold tracking-tight">Admin</h1>
          <p className="text-sm text-muted-foreground">
            Manage measurements (stored as data, no code changes needed) and lab member roles.
          </p>
        </header>

        <AdminPanel
          measurements={measurements}
          profiles={profiles}
          resultCountByMeasurement={resultCountByMeasurement}
        />
      </div>
    </AppShell>
  );
}
