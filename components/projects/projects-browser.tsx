"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, FolderKanban, Search } from "lucide-react";
import type { Project } from "@/lib/db/types";
import { formatIst } from "@/lib/domain/time";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";

export function ProjectsBrowser({
  projects,
  experimentCountByProject,
  profileNameById,
}: {
  projects: Project[];
  experimentCountByProject: Record<string, number>;
  profileNameById: Record<string, string>;
}) {
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.description ?? "").toLowerCase().includes(q)
    );
  }, [projects, query]);

  if (projects.length === 0) {
    return (
      <div className="rounded-lg border border-dashed bg-card p-10 text-center">
        <FolderKanban className="mx-auto h-8 w-8 text-muted-foreground" />
        <h2 className="mt-3 text-base font-semibold">No projects yet</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Use &ldquo;New project&rdquo; above to create your first study workspace.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter projects..."
            aria-label="Filter projects"
            className="pl-9"
          />
        </div>
        <span className="text-xs tabular-nums text-muted-foreground">
          Showing {filtered.length} of {projects.length} project
          {projects.length === 1 ? "" : "s"}
        </span>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-lg border bg-card p-8 text-center">
          <p className="text-sm text-muted-foreground">
            No projects match &ldquo;{query}&rdquo;.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((project) => {
            const count = experimentCountByProject[project.id] ?? 0;
            const creator = project.created_by
              ? profileNameById[project.created_by]
              : null;

            return (
              <Link
                key={project.id}
                href={`/projects/${project.id}`}
                className="group flex flex-col justify-between rounded-lg border bg-card p-5 text-card-foreground shadow-2xs transition-colors hover:border-primary/50 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="text-base font-semibold leading-snug tracking-tight group-hover:text-primary">
                      {project.name}
                    </h2>
                    <Badge variant="secondary" className="shrink-0 tabular-nums">
                      {count} exp
                    </Badge>
                  </div>
                  <p className="line-clamp-2 text-sm text-muted-foreground">
                    {project.description || "No description provided."}
                  </p>
                </div>

                <div className="mt-5 flex items-center justify-between border-t pt-3 text-xs text-muted-foreground">
                  <span className="truncate tabular-nums">
                    {creator ? `${creator} · ` : ""}
                    {formatIst(project.created_at)}
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1 font-medium text-foreground group-hover:text-primary">
                    Open
                    <ArrowRight className="h-3.5 w-3.5" />
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
