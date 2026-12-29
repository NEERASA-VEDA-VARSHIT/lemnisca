"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import type { ExperimentSheet, SheetCell } from "@/lib/domain/sheet";
import { formatIst } from "@/lib/domain/time";
import { setPrimaryResult, toggleFlagResult } from "@/server/actions/results";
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
import { Select } from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { ContactDisplay } from "./contact-display";
import { StatusBadge } from "./status-badge";

function formatResultValue(cell: SheetCell): string {
  const r = cell.primaryResult;
  if (!r) return "—";
  if (r.value !== null) {
    return `${r.value}${r.unit ? ` ${r.unit}` : ""}`;
  }
  return r.value_text ?? "—";
}

export function ExperimentSheetView({
  experimentId,
  sheet,
  highlightedId,
}: {
  experimentId: string;
  sheet: ExperimentSheet;
  highlightedId?: string | null;
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [expandedCellKey, setExpandedCellKey] = useState<string | null>(null);
  const [sampleQuery, setSampleQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "attention">("all");

  const filteredRows = useMemo(() => {
    const q = sampleQuery.trim().toLowerCase();
    return sheet.rows.filter((row) => {
      if (q) {
        const labelMatch = row.sample.label.toLowerCase().includes(q);
        const vesselMatch = (row.sample.vessel ?? "").toLowerCase().includes(q);
        if (!labelMatch && !vesselMatch) return false;
      }
      if (statusFilter === "attention") {
        const hasAttention = sheet.columns.some((m) => {
          const st = row.cells[m.id]?.status;
          return st === "missing" || st === "flagged" || st === "pending";
        });
        if (!hasAttention) return false;
      }
      return true;
    });
  }, [sheet.rows, sheet.columns, sampleQuery, statusFilter]);

  async function handleToggleFlag(resultId: string, currentFlagged: boolean) {
    setBusyId(resultId);
    try {
      await toggleFlagResult({
        experimentId,
        resultId,
        flagged: !currentFlagged,
      });
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleMakePrimary(resultId: string) {
    setBusyId(resultId);
    try {
      await setPrimaryResult({ experimentId, resultId });
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Card id="experiment-sheet">
      <CardHeader className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <CardTitle>Sample measurement sheet</CardTitle>
            <CardDescription>
              Generated from samples, measurements, results, and expectations. Sample labels preserve exact string formatting; unknown sampling times appear last (IST).
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1">
              <StatusBadge status="done" />{" "}
              <span className="font-scientific">{sheet.counts.done}</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <StatusBadge status="pending" />{" "}
              <span className="font-scientific">{sheet.counts.pending}</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <StatusBadge status="missing" />{" "}
              <span className="font-scientific">{sheet.counts.missing}</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <StatusBadge status="flagged" />{" "}
              <span className="font-scientific">{sheet.counts.flagged}</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <StatusBadge status="not_needed" />{" "}
              <span className="font-scientific">{sheet.counts.not_needed}</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <StatusBadge status="blank" />{" "}
              <span className="font-scientific">{sheet.counts.blank}</span>
            </span>
          </div>
        </div>

        {sheet.rows.length > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex w-full flex-wrap items-center gap-2.5 sm:w-auto">
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  type="search"
                  value={sampleQuery}
                  onChange={(e) => setSampleQuery(e.target.value)}
                  placeholder="Filter sample label or vessel..."
                  aria-label="Filter sheet samples"
                  className="pl-9"
                />
              </div>
              <div className="w-full sm:w-48">
                <Select
                  aria-label="Filter sheet by row status"
                  value={statusFilter}
                  onChange={(e) =>
                    setStatusFilter(e.target.value as "all" | "attention")
                  }
                >
                  <option value="all">All samples</option>
                  <option value="attention">Needs attention only</option>
                </Select>
              </div>
            </div>
            <span className="font-scientific text-xs text-muted-foreground">
              Showing {filteredRows.length} of {sheet.rows.length} sample
              {sheet.rows.length === 1 ? "" : "s"}
            </span>
          </div>
        ) : null}
      </CardHeader>

      <CardContent>
        {sheet.rows.length === 0 ? (
          <EmptyState
            title="No samples recorded yet"
            description="Open the Setup tab to add samples individually or via batch paste."
          />
        ) : sheet.columns.length === 0 ? (
          <EmptyState
            title="No measurements configured yet"
            description="Configure measurements in Admin to populate experiment sheet columns."
          />
        ) : filteredRows.length === 0 ? (
          <EmptyState
            title="No matching samples"
            description="Clear the sample search or attention filter to display all rows."
            action={
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setSampleQuery("");
                  setStatusFilter("all");
                }}
              >
                Reset sheet filter
              </Button>
            }
          />
        ) : (
          <div className="rounded-md border border-border">
            <Table>
              <TableHeader>
                <TableRow className="bg-elevated/40 hover:bg-elevated/40">
                  <TableHead className="sticky left-0 z-20 min-w-28 border-r border-border bg-card">
                    Sample
                  </TableHead>
                  <TableHead className="min-w-24">Vessel</TableHead>
                  <TableHead className="min-w-36">Sampled at (IST)</TableHead>
                  {sheet.columns.map((m) => (
                    <TableHead key={m.id} className="min-w-40">
                      <div className="font-semibold text-foreground">{m.name}</div>
                      <div className="font-scientific text-[11px] font-normal text-muted-foreground">
                        {m.unit ?? "unitless"} &middot; due {m.due_hours}h
                      </div>
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredRows.map((row) => {
                  const isRowHighlighted = highlightedId === `sample-${row.sample.id}`;
                  return (
                    <TableRow
                      key={row.sample.id}
                      id={`sample-${row.sample.id}`}
                      className={cn(
                        isRowHighlighted && "bg-[var(--status-pending-bg)]"
                      )}
                    >
                      <TableCell
                        className={cn(
                          "font-scientific sticky left-0 z-10 border-r border-border bg-card font-semibold text-foreground",
                          isRowHighlighted && "bg-[var(--status-pending-bg)]"
                        )}
                      >
                        {row.sample.label}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {row.sample.vessel ?? "—"}
                      </TableCell>
                      <TableCell className="font-scientific whitespace-nowrap text-xs text-muted-foreground">
                        {row.sample.sampled_at
                          ? formatIst(row.sample.sampled_at)
                          : "Unknown"}
                      </TableCell>
                      {sheet.columns.map((m) => {
                        const cell = row.cells[m.id];
                        const cellKey = `${row.sample.id}:${m.id}`;
                        const cellDomId = `cell-${row.sample.id}-${m.id}`;
                        const primary = cell.primaryResult;
                        const isExpanded = expandedCellKey === cellKey;
                        const isCellHighlighted = highlightedId === cellDomId;

                        return (
                          <TableCell
                            key={m.id}
                            id={cellDomId}
                            className={cn(
                              "min-w-40 align-top transition-colors",
                              isCellHighlighted &&
                                "bg-[var(--status-pending-bg)] ring-1 ring-inset ring-[var(--status-pending-border)]"
                            )}
                          >
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <StatusBadge status={cell.status} />
                                {primary ? (
                                  primary.upload_id ? (
                                    <Link
                                      href={`/review/${primary.upload_id}`}
                                      className="font-scientific text-[10px] text-primary underline underline-offset-2"
                                      title={`Source upload ${primary.upload_id}`}
                                    >
                                      src
                                    </Link>
                                  ) : (
                                    <span
                                      className="font-scientific text-[10px] text-muted-foreground"
                                      title={`Result ID: ${primary.id}`}
                                    >
                                      #{primary.id.slice(0, 6)}
                                    </span>
                                  )
                                ) : null}
                              </div>

                              {primary ? (
                                <div className="space-y-1">
                                  <div className="font-scientific text-sm font-medium text-foreground">
                                    {formatResultValue(cell)}
                                    {primary.dilution !== 1 ? (
                                      <span className="ml-1 text-[11px] font-normal text-muted-foreground">
                                        ({primary.raw_value}&times;{primary.dilution})
                                      </span>
                                    ) : null}
                                  </div>
                                  <div className="flex flex-wrap items-center gap-2">
                                    <button
                                      type="button"
                                      disabled={busyId === primary.id}
                                      onClick={() =>
                                        handleToggleFlag(primary.id, primary.flagged)
                                      }
                                      className="text-[11px] text-muted-foreground underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                                    >
                                      {primary.flagged ? "Unflag" : "Flag"}
                                    </button>
                                    {cell.allResults.length > 1 ? (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setExpandedCellKey(isExpanded ? null : cellKey)
                                        }
                                        className="font-scientific text-[11px] text-muted-foreground underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                                      >
                                        {isExpanded
                                          ? "Hide alt"
                                          : `+${cell.allResults.length - 1} alt`}
                                      </button>
                                    ) : null}
                                  </div>
                                </div>
                              ) : null}

                              {cell.status === "missing" ||
                              cell.status === "pending" ||
                              cell.status === "flagged" ? (
                                <div>
                                  <ContactDisplay contact={cell.contact} />
                                </div>
                              ) : null}

                              {isExpanded && cell.allResults.length > 1 ? (
                                <div className="mt-1 space-y-1 rounded border border-border bg-elevated/60 p-1.5 text-[11px]">
                                  {cell.allResults.map((alt) => (
                                    <div
                                      key={alt.id}
                                      className="flex items-center justify-between gap-2"
                                    >
                                      <span className="font-scientific">
                                        {alt.value !== null
                                          ? `${alt.value} ${alt.unit ?? ""}`
                                          : alt.value_text ?? "—"}
                                        {alt.is_primary ? " (primary)" : ""}
                                      </span>
                                      {!alt.is_primary ? (
                                        <Button
                                          type="button"
                                          size="sm"
                                          variant="outline"
                                          className="h-5 px-1.5 text-[10px]"
                                          disabled={busyId === alt.id}
                                          onClick={() => handleMakePrimary(alt.id)}
                                        >
                                          Use
                                        </Button>
                                      ) : null}
                                    </div>
                                  ))}
                                </div>
                              ) : null}
                            </div>
                          </TableCell>
                        );
                      })}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
