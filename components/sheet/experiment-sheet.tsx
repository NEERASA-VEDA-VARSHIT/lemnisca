"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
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
}: {
  experimentId: string;
  sheet: ExperimentSheet;
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [expandedCellKey, setExpandedCellKey] = useState<string | null>(null);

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
      <CardHeader className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>Experiment sheet</CardTitle>
            <CardDescription>
              Generated from samples, measurements, results, and expectations. Unknown sample times appear last; times shown in IST.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <StatusBadge status="done" /> <span>{sheet.counts.done}</span>
            <StatusBadge status="pending" /> <span>{sheet.counts.pending}</span>
            <StatusBadge status="missing" /> <span>{sheet.counts.missing}</span>
            <StatusBadge status="flagged" /> <span>{sheet.counts.flagged}</span>
            <StatusBadge status="not_needed" /> <span>{sheet.counts.not_needed}</span>
            <StatusBadge status="blank" /> <span>{sheet.counts.blank}</span>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {sheet.rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No samples yet. Add samples below to build the sheet.
          </p>
        ) : sheet.columns.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No measurements configured yet.
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Sample</TableHead>
                <TableHead>Vessel</TableHead>
                <TableHead>Sampled at (IST)</TableHead>
                {sheet.columns.map((m) => (
                  <TableHead key={m.id}>
                    <div>{m.name}</div>
                    <div className="text-[11px] font-normal text-muted-foreground">
                      {m.unit ?? "unitless"} &middot; due {m.due_hours}h
                    </div>
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {sheet.rows.map((row) => (
                <TableRow
                  key={row.sample.id}
                  id={`sample-${row.sample.id}`}
                  className="target:bg-amber-50/70"
                >
                  <TableCell className="font-mono font-medium">
                    {row.sample.label}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {row.sample.vessel ?? "—"}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-xs">
                    {row.sample.sampled_at ? formatIst(row.sample.sampled_at) : "Unknown"}
                  </TableCell>
                  {sheet.columns.map((m) => {
                    const cell = row.cells[m.id];
                    const cellKey = `${row.sample.id}:${m.id}`;
                    const primary = cell.primaryResult;
                    const isExpanded = expandedCellKey === cellKey;

                    return (
                      <TableCell
                        key={m.id}
                        id={`cell-${row.sample.id}-${m.id}`}
                        className="min-w-36 align-top target:bg-amber-50/80 target:ring-2 target:ring-amber-400"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <StatusBadge status={cell.status} />
                            {primary ? (
                              primary.upload_id ? (
                                <Link
                                  href={`/review/${primary.upload_id}`}
                                  className="font-mono text-[10px] text-primary underline underline-offset-2"
                                  title={`Source upload ${primary.upload_id}`}
                                >
                                  src
                                </Link>
                              ) : (
                                <span
                                  className="font-mono text-[10px] text-muted-foreground"
                                  title={`Result ID: ${primary.id}`}
                                >
                                  #{primary.id.slice(0, 6)}
                                </span>
                              )
                            ) : null}
                          </div>

                          {primary ? (
                            <div className="space-y-1">
                              <div className="font-medium">
                                {formatResultValue(cell)}
                                {primary.dilution !== 1 ? (
                                  <span className="ml-1 text-[11px] text-muted-foreground">
                                    ({primary.raw_value}&times;{primary.dilution})
                                  </span>
                                ) : null}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={busyId === primary.id}
                                  onClick={() =>
                                    handleToggleFlag(primary.id, primary.flagged)
                                  }
                                  className="text-[11px] text-muted-foreground underline underline-offset-2 hover:text-foreground"
                                >
                                  {primary.flagged ? "Unflag" : "Flag"}
                                </button>
                                {cell.allResults.length > 1 ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedCellKey(isExpanded ? null : cellKey)
                                    }
                                    className="text-[11px] text-muted-foreground underline underline-offset-2 hover:text-foreground"
                                  >
                                    {isExpanded
                                      ? "Hide history"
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
                            <div className="mt-1 space-y-1 rounded border bg-muted/30 p-1.5 text-[11px]">
                              {cell.allResults.map((alt) => (
                                <div
                                  key={alt.id}
                                  className="flex items-center justify-between gap-2"
                                >
                                  <span>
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
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
