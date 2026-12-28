"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, FlaskConical, Search } from "lucide-react";
import type { Experiment, Profile } from "@/lib/db/types";
import type { ExperimentStats } from "@/lib/db/queries";
import { formatIst } from "@/lib/domain/time";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

export function ExperimentsBrowser({
  experiments,
  profiles,
  statsByExperiment,
}: {
  experiments: Experiment[];
  profiles: Profile[];
  statsByExperiment: Record<string, ExperimentStats>;
}) {
  const [query, setQuery] = useState("");
  const [ownerFilter, setOwnerFilter] = useState("all");

  const profileMap = useMemo(
    () => new Map(profiles.map((p) => [p.id, p.name])),
    [profiles]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return experiments.filter((exp) => {
      if (ownerFilter !== "all" && exp.owner_id !== ownerFilter) {
        return false;
      }
      if (!q) return true;
      const ownerName = exp.owner_id ? profileMap.get(exp.owner_id) ?? "" : "";
      return (
        exp.code.toLowerCase().includes(q) ||
        exp.name.toLowerCase().includes(q) ||
        (exp.human_summary ?? "").toLowerCase().includes(q) ||
        ownerName.toLowerCase().includes(q)
      );
    });
  }, [experiments, ownerFilter, query, profileMap]);

  if (experiments.length === 0) {
    return (
      <div className="rounded-lg border border-dashed bg-card p-10 text-center">
        <FlaskConical className="mx-auto h-8 w-8 text-muted-foreground" />
        <h2 className="mt-3 text-base font-semibold">No experiments yet</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Use &ldquo;New experiment&rdquo; above to add the first run to this project.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex w-full flex-wrap items-center gap-2.5 sm:w-auto">
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter by code, name, or owner..."
              aria-label="Filter experiments"
              className="pl-9"
            />
          </div>
          <div className="w-full sm:w-44">
            <Select
              aria-label="Filter by owner"
              value={ownerFilter}
              onChange={(e) => setOwnerFilter(e.target.value)}
            >
              <option value="all">All owners</option>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </div>
        </div>
        <span className="text-xs tabular-nums text-muted-foreground">
          Showing {filtered.length} of {experiments.length} experiment
          {experiments.length === 1 ? "" : "s"}
        </span>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-lg border bg-card p-8 text-center">
          <p className="text-sm text-muted-foreground">
            No experiments match the current filter.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((exp) => {
            const ownerName = exp.owner_id
              ? profileMap.get(exp.owner_id) ?? "Unassigned"
              : "Unassigned";
            const stats = statsByExperiment[exp.id] ?? {
              sampleCount: 0,
              uploadCount: 0,
              pendingReviewCount: 0,
            };

            return (
              <Link
                key={exp.id}
                href={`/experiments/${exp.id}`}
                className="group flex flex-col justify-between rounded-lg border bg-card p-5 text-card-foreground shadow-2xs transition-colors hover:border-primary/50 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className="font-mono">
                        {exp.code}
                      </Badge>
                      {stats.pendingReviewCount > 0 ? (
                        <span
                          className="inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-medium tabular-nums"
                          style={{
                            backgroundColor: "var(--status-pending-bg)",
                            color: "var(--status-pending-fg)",
                            borderColor: "var(--status-pending-border)",
                          }}
                        >
                          {stats.pendingReviewCount} to review
                        </span>
                      ) : null}
                    </div>
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {formatIst(exp.created_at)}
                    </span>
                  </div>

                  <h2 className="text-base font-semibold leading-snug tracking-tight group-hover:text-primary">
                    {exp.name}
                  </h2>

                  <p className="line-clamp-2 text-sm text-muted-foreground">
                    {exp.human_summary || "No protocol notes added yet."}
                  </p>
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs text-muted-foreground">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
                    <span>Owner: {ownerName}</span>
                    <span>&middot;</span>
                    <span>{stats.sampleCount} samples</span>
                    <span>&middot;</span>
                    <span>{stats.uploadCount} files</span>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 font-medium text-foreground group-hover:text-primary">
                    Workspace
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
