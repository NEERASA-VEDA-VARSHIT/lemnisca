import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/db/queries";
import { LoginForm } from "@/components/auth/login-form";
import { ThemeToggle } from "@/components/theme/theme-toggle";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const session = await getCurrentProfile();
  if (session) {
    redirect("/projects");
  }

  const params = await searchParams;
  const nextPath = params.next || "/projects";

  return (
    <main className="relative flex min-h-screen items-center justify-center bg-background p-6">
      <div className="absolute right-4 top-4">
        <ThemeToggle />
      </div>
      <LoginForm nextPath={nextPath} />
    </main>
  );
}
