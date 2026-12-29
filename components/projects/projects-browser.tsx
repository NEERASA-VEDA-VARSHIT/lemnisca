"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, FolderKanban, Search } from "lucide-react";
import type { Profile, Project } from "@/lib/db/types";
import type { ProjectSummary } from "@/lib/db/queries";
import { formatIst } from "@/lib/domain/time";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

export function ProjectsBrowser({
  projects,
  profiles = [],
  experimentCountByProject,
  projectSummaryById = {},
  profileNameById,
}: {
  projects: Project[];
  profiles?: Profile[];
  experimentCountByProject: Record<string, number>;
  projectSummaryById?: Record<string, ProjectSummary>;
  profileNameById: Record<string, string>;
}) {
  const [query, setQuery] = useState("");
  const [creatorFilter, setCreatorFilter] = useState("all");
  const [sortBy, setSortBy] = useState<"activity" | "newest" | "name" | "experiments">(
    "activity"
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matched = projects.filter((p) => {
      if (creatorFilter !== "all" && p.created_by !== creatorFilter) {
        return false;
      }
      if (!q) return true;
      const creatorName = p.created_by
        ? profileNameById[p.created_by] ?? ""
        : "";
      return (
        p.name.toLowerCase().includes(q) ||
        (p.description ?? "").toLowerCase().includes(q) ||
        creatorName.toLowerCase().includes(q)
      );
    });

    return [...matched].sort((a, b) => {
      if (sortBy === "name") {
        return a.name.localeCompare(b.name);
      }
      if (sortBy === "experiments") {
        const ca =
          projectSummaryById[a.id]?.experimentCount ??
          experimentCountByProject[a.id] ??
          0;
        const cb =
          projectSummaryById[b.id]?.experimentCount ??
          experimentCountByProject[b.id] ??
          0;
        return cb - ca || b.created_at.localeCompare(a.created_at);
      }
      if (sortBy === "newest") {
        return b.created_at.localeCompare(a.created_at);
      }
      const ta = projectSummaryById[a.id]?.latestActivityAt ?? a.created_at;
      const tb = projectSummaryById[b.id]?.latestActivityAt ?? b.created_at;
      return tb.localeCompare(ta);
    });
  }, [
    projects,
    query,
    creatorFilter,
    sortBy,
    profileNameById,
    projectSummaryById,
    experimentCountByProject,
  ]);

  if (projects.length === 0) {
    return (
      <EmptyState
        icon={<FolderKanban className="h-5 w-5" />}
        title="No projects yet"
        description='Use "New project" above to create your first study workspace.'
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex w-full flex-wrap items-center gap-2.5 sm:w-auto">
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search projects, notes, or creator..."
              aria-label="Filter projects"
              className="pl-9"
            />
          </div>

          {profiles.length > 0 ? (
            <div className="w-full sm:w-44">
              <Select
                aria-label="Filter by creator"
                value={creatorFilter}
                onChange={(e) => setCreatorFilter(e.target.value)}
              >
                <option value="all">All creators</option>
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </div>
          ) : null}

          <div className="w-full sm:w-44">
            <Select
              aria-label="Sort projects"
              value={sortBy}
              onChange={(e) =>
                setSortBy(
                  e.target.value as "activity" | "newest" | "name" | "experiments"
                )
              }
            >
              <option value="activity">Recent activity</option>
              <option value="newest">Newest created</option>
              <option value="experiments">Most experiments</option>
              <option value="name">Name (A-Z)</option>
            </Select>
          </div>
        </div>

        <span className="font-scientific text-xs text-muted-foreground">
          Showing {filtered.length} of {projects.length} project
          {projects.length === 1 ? "" : "s"}
        </span>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No matching projects"
          description="Try clearing your search or creator filter to see all workspaces."
          action={
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setQuery("");
                setCreatorFilter("all");
              }}
            >
              Reset filters
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((project) => {
            const summary = projectSummaryById[project.id];
            const expCount =
              summary?.experimentCount ?? experimentCountByProject[project.id] ?? 0;
            const sampleCount = summary?.sampleCount ?? 0;
            const pendingCount = summary?.pendingReviewCount ?? 0;
            const activityAt = summary?.latestActivityAt ?? project.created_at;
            const creator = project.created_by
              ? profileNameById[project.created_by]
              : null;

            return (
              <Link
                key={project.id}
                href={`/projects/${project.id}`}
                className="group flex flex-col justify-between rounded-lg border border-border bg-card p-5 text-card-foreground shadow-[var(--shadow-surface)] transition-colors hover:border-primary/50 hover:bg-elevated/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="text-base font-semibold leading-snug tracking-tight group-hover:text-primary">
                      {project.name}
                    </h2>
                    <Badge variant="secondary" className="font-scientific shrink-0">
                      {expCount} exp
                    </Badge>
                  </div>

                  <p className="line-clamp-2 text-sm text-muted-foreground">
                    {project.description || "No description provided."}
                  </p>

                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <Badge variant="neutral" className="font-scientific">
                      {sampleCount} sample{sampleCount === 1 ? "" : "s"}
                    </Badge>
                    {pendingCount > 0 ? (
                      <Badge variant="warning" className="font-scientific">
                        {pendingCount} to review
                      </Badge>
                    ) : null}
                  </div>
                </div>

                <div className="mt-5 flex items-center justify-between gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
                  <span className="font-scientific truncate">
                    {creator ? `${creator} · ` : ""}
                    {formatIst(activityAt)}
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
