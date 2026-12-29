import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFoundPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-background px-4 text-center text-foreground">
      <p className="font-scientific text-xs uppercase tracking-wider text-muted-foreground">
        404 &middot; Not Found
      </p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight">
        Resource not found
      </h1>
      <p className="mt-2 max-w-md text-sm text-muted-foreground">
        The requested project, experiment, or upload could not be found or is unavailable.
      </p>
      <div className="mt-6">
        <Button asChild>
          <Link href="/projects">Back to projects</Link>
        </Button>
      </div>
    </main>
  );
}
