import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/db/queries";

export default async function HomePage() {
  const session = await getCurrentProfile();
  if (!session) {
    redirect("/login");
  }
  redirect("/projects");
}
