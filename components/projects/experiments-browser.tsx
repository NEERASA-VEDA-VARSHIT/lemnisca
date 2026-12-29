"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, FlaskConical, LayoutGrid, List, Search } from "lucide-react";
import type { Experiment, Profile } from "@/lib/db/types";
import type { ExperimentStats } from "@/lib/db/queries";
import { formatIst } from "@/lib/domain/time";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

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
  const [reviewFilter, setReviewFilter] = useState<"all" | "needs_review" | "clear">(
    "all"
  );
  const [viewMode, setViewMode] = useState<"cards" | "table">("cards");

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
      const pending = statsByExperiment[exp.id]?.pendingReviewCount ?? 0;
      if (reviewFilter === "needs_review" && pending === 0) return false;
      if (reviewFilter === "clear" && pending > 0) return false;

      if (!q) return true;
      const ownerName = exp.owner_id ? profileMap.get(exp.owner_id) ?? "" : "";
      return (
        exp.code.toLowerCase().includes(q) ||
        exp.name.toLowerCase().includes(q) ||
        (exp.human_summary ?? "").toLowerCase().includes(q) ||
        ownerName.toLowerCase().includes(q)
      );
    });
  }, [experiments, ownerFilter, reviewFilter, query, profileMap, statsByExperiment]);

  if (experiments.length === 0) {
    return (
      <EmptyState
        icon={<FlaskConical className="h-5 w-5" />}
        title="No experiments yet"
        description='Use "New experiment" above to add the first run to this project.'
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
              placeholder="Filter code, name, or owner..."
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
          <div className="w-full sm:w-44">
            <Select
              aria-label="Filter by review status"
              value={reviewFilter}
              onChange={(e) =>
                setReviewFilter(e.target.value as "all" | "needs_review" | "clear")
              }
            >
              <option value="all">All upload states</option>
              <option value="needs_review">Needs file review</option>
              <option value="clear">No pending reviews</option>
            </Select>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="font-scientific text-xs text-muted-foreground">
            Showing {filtered.length} of {experiments.length} experiment
            {experiments.length === 1 ? "" : "s"}
          </span>
          <div
            className="inline-flex items-center rounded-md border border-border bg-card p-0.5"
            role="group"
            aria-label="Experiment layout mode"
          >
            <button
              type="button"
              onClick={() => setViewMode("cards")}
              aria-pressed={viewMode === "cards"}
              title="Card view"
              className={`inline-flex h-7 items-center gap-1 rounded px-2 text-xs font-medium transition-colors ${
                viewMode === "cards"
                  ? "bg-elevated text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Cards</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("table")}
              aria-pressed={viewMode === "table"}
              title="Table view"
              className={`inline-flex h-7 items-center gap-1 rounded px-2 text-xs font-medium transition-colors ${
                viewMode === "table"
                  ? "bg-elevated text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <List className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Table</span>
            </button>
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No matching experiments"
          description="Adjust your search query, owner, or review status filter."
          action={
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setQuery("");
                setOwnerFilter("all");
                setReviewFilter("all");
              }}
            >
              Reset filters
            </Button>
          }
        />
      ) : viewMode === "table" ? (
        <div className="rounded-lg border border-border bg-card shadow-[var(--shadow-surface)]">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Code</TableHead>
                <TableHead>Experiment</TableHead>
                <TableHead>Owner</TableHead>
                <TableHead className="text-right">Samples</TableHead>
                <TableHead className="text-right">Files</TableHead>
                <TableHead>Review queue</TableHead>
                <TableHead>Created (IST)</TableHead>
                <TableHead className="text-right">Open</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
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
                  <TableRow key={exp.id}>
                    <TableCell>
                      <Badge variant="outline" className="font-scientific">
                        {exp.code}
                      </Badge>
                    </TableCell>
                    <TableCell className="max-w-xs">
                      <Link
                        href={`/experiments/${exp.id}`}
                        className="font-medium text-foreground hover:text-primary hover:underline"
                      >
                        {exp.name}
                      </Link>
                      {exp.human_summary ? (
                        <p className="truncate text-xs text-muted-foreground">
                          {exp.human_summary}
                        </p>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {ownerName}
                    </TableCell>
                    <TableCell className="font-scientific text-right text-xs">
                      {stats.sampleCount}
                    </TableCell>
                    <TableCell className="font-scientific text-right text-xs">
                      {stats.uploadCount}
                    </TableCell>
                    <TableCell>
                      {stats.pendingReviewCount > 0 ? (
                        <Badge variant="warning" className="font-scientific">
                          {stats.pendingReviewCount} to review
                        </Badge>
                      ) : (
                        <Badge variant="neutral">Clear</Badge>
                      )}
                    </TableCell>
                    <TableCell className="font-scientific whitespace-nowrap text-xs text-muted-foreground">
                      {formatIst(exp.created_at)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Link
                        href={`/experiments/${exp.id}`}
                        className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                      >
                        <span>Workspace</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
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
                className="group flex flex-col justify-between rounded-lg border border-border bg-card p-5 text-card-foreground shadow-[var(--shadow-surface)] transition-colors hover:border-primary/50 hover:bg-elevated/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className="font-scientific">
                        {exp.code}
                      </Badge>
                      {stats.pendingReviewCount > 0 ? (
                        <Badge variant="warning" className="font-scientific">
                          {stats.pendingReviewCount} to review
                        </Badge>
                      ) : null}
                    </div>
                    <span className="font-scientific text-xs text-muted-foreground">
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

                <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
                  <div className="font-scientific flex flex-wrap items-center gap-x-3 gap-y-1">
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
