"use client";

import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/db/browser";
import { Button } from "@/components/ui/button";

export function SignOutButton({ className }: { className?: string }) {
  const router = useRouter();

  async function handleSignOut() {
    const supabase = createSupabaseBrowserClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <Button
      variant="outline"
      size="sm"
      className={className}
      onClick={handleSignOut}
    >
      Sign out
    </Button>
  );
}
