import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/db/queries";
import { LoginForm } from "@/components/auth/login-form";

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
    <main className="flex min-h-screen items-center justify-center p-6">
      <LoginForm nextPath={nextPath} />
    </main>
  );
}
