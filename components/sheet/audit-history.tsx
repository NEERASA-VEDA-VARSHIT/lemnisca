"use client";

import { useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  History,
  Search,
} from "lucide-react";
import type {
  AuditLogRow,
  Experiment,
  Measurement,
  Profile,
  ResultRow,
  Sample,
  UploadRow,
} from "@/lib/db/types";
import {
  formatActivityEvent,
  type FormattedActivity,
} from "@/lib/domain/activity";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";

const PAGE_SIZE = 10;

export function AuditHistory({
  logs,
  profiles,
  experiment,
  samples = [],
  measurements = [],
  uploads = [],
  results = [],
}: {
  logs: AuditLogRow[];
  profiles: Profile[];
  experiment?: Experiment;
  samples?: Sample[];
  measurements?: Measurement[];
  uploads?: UploadRow[];
  results?: ResultRow[];
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);

  const formatted = useMemo(() => {
    const ctx = {
      profiles,
      experiments: experiment ? [experiment] : [],
      samples,
      measurements,
      uploads,
      results,
    };
    return logs.map((row) => formatActivityEvent(row, ctx));
  }, [logs, profiles, experiment, samples, measurements, uploads, results]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return formatted;
    return formatted.filter(
      (item) =>
        item.sentence.toLowerCase().includes(q) ||
        (item.changeSummary ?? "").toLowerCase().includes(q) ||
        item.actor.toLowerCase().includes(q) ||
        item.dayLabel.toLowerCase().includes(q)
    );
  }, [formatted, query]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  const groupedByDay = useMemo(() => {
    const groups: Array<{
      dayKey: string;
      dayLabel: string;
      items: FormattedActivity[];
    }> = [];
    for (const item of pageItems) {
      const last = groups[groups.length - 1];
      if (last && last.dayKey === item.dayKey) {
        last.items.push(item);
      } else {
        groups.push({
          dayKey: item.dayKey,
          dayLabel: item.dayLabel,
          items: [item],
        });
      }
    }
    return groups;
  }, [pageItems]);

  return (
    <Card id="experiment-audit">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <CardTitle>History ({logs.length})</CardTitle>
          <CardDescription>
            Plain-language log of experiment activity recorded automatically.
          </CardDescription>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? (
            <>
              <ChevronUp className="h-4 w-4" />
              <span>Hide history</span>
            </>
          ) : (
            <>
              <ChevronDown className="h-4 w-4" />
              <span>Show history</span>
            </>
          )}
        </Button>
      </CardHeader>

      {open ? (
        <CardContent className="space-y-4">
          {logs.length === 0 ? (
            <EmptyState
              icon={<History className="h-5 w-5" />}
              title="No history recorded yet"
              description="Changes to samples, results, files, rules, and comments will appear here."
            />
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative w-full sm:w-72">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    type="search"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Search history..."
                    aria-label="Search experiment history"
                    className="pl-9"
                  />
                </div>
                <span className="font-scientific text-xs text-muted-foreground">
                  {filtered.length} event{filtered.length === 1 ? "" : "s"}
                </span>
              </div>

              {filtered.length === 0 ? (
                <EmptyState
                  title="No matching history"
                  action={
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setQuery("");
                        setPage(1);
                      }}
                    >
                      Clear search
                    </Button>
                  }
                />
              ) : (
                <div className="space-y-4">
                  {groupedByDay.map((group) => (
                    <div key={group.dayKey} className="space-y-1.5">
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        {group.dayLabel}
                      </h3>
                      <div className="divide-y divide-border rounded-md border border-border bg-card">
                        {group.items.map((item) => (
                          <div
                            key={item.id}
                            className="flex flex-col gap-1 px-3.5 py-2.5 text-xs sm:flex-row sm:items-start sm:justify-between sm:gap-4"
                          >
                            <div className="min-w-0 space-y-0.5">
                              <p className="font-medium text-foreground">
                                {item.sentence}
                              </p>
                              {item.changeSummary ? (
                                <p className="font-scientific text-[11px] text-muted-foreground">
                                  {item.changeSummary}
                                </p>
                              ) : null}
                            </div>
                            <span className="font-scientific shrink-0 text-[11px] text-muted-foreground">
                              {item.timeLabel}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}

                  {totalPages > 1 ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                      <span className="font-scientific text-xs text-muted-foreground">
                        Page {safePage} of {totalPages}
                      </span>
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={safePage <= 1}
                          onClick={() => setPage((p) => Math.max(1, p - 1))}
                        >
                          <ChevronLeft className="h-3.5 w-3.5" />
                          <span>Previous</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={safePage >= totalPages}
                          onClick={() =>
                            setPage((p) => Math.min(totalPages, p + 1))
                          }
                        >
                          <span>Next</span>
                          <ChevronRight className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  ) : null}
                </div>
              )}
            </>
          )}
        </CardContent>
      ) : null}
    </Card>
  );
}
