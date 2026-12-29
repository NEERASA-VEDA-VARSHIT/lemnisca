import { redirect } from "next/navigation";
import { getCurrentProfile, getDashboardData } from "@/lib/db/queries";
import { WorkspaceDashboard } from "@/components/dashboard/workspace-dashboard";
import { AppShell } from "@/components/layout/app-shell";

export default async function HomePage() {
  const session = await getCurrentProfile();
  if (!session) {
    redirect("/login");
  }

  const data = await getDashboardData();
  const userName = session.profile?.name ?? session.email ?? session.userId;
  const userRole = session.profile?.role ?? "member";

  return (
    <AppShell
      userName={userName}
      userRole={userRole}
      activeNav="dashboard"
      breadcrumbs={[{ label: "Dashboard" }]}
    >
      <WorkspaceDashboard userName={userName} userRole={userRole} data={data} />
    </AppShell>
  );
}
