"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileText, Flag, MoreHorizontal, Search } from "lucide-react";
import type { Profile, UploadRow } from "@/lib/db/types";
import type { ExperimentSheet, SheetCell } from "@/lib/domain/sheet";
import { formatIst } from "@/lib/domain/time";
import { setExpectation } from "@/server/actions/expectations";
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
import { Tooltip } from "@/components/ui/tooltip";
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
  profiles = [],
  uploads = [],
  highlightedId,
}: {
  experimentId: string;
  sheet: ExperimentSheet;
  profiles?: Profile[];
  uploads?: UploadRow[];
  highlightedId?: string | null;
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [expandedCellKey, setExpandedCellKey] = useState<string | null>(null);
  const [openMenuCellKey, setOpenMenuCellKey] = useState<string | null>(null);
  const [editingContactCellKey, setEditingContactCellKey] = useState<string | null>(
    null
  );
  const [selectedContactId, setSelectedContactId] = useState<string>("");
  const [actionError, setActionError] = useState<string | null>(null);
  const [sampleQuery, setSampleQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "attention">("all");

  const uploadMap = useMemo(
    () => new Map(uploads.map((u) => [u.id, u])),
    [uploads]
  );

  useEffect(() => {
    if (!openMenuCellKey) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpenMenuCellKey(null);
    }
    function onPointerDown(e: PointerEvent) {
      const target = e.target as HTMLElement | null;
      if (!target?.closest("[data-cell-menu]")) {
        setOpenMenuCellKey(null);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, [openMenuCellKey]);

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
    setActionError(null);
    setBusyId(resultId);
    setOpenMenuCellKey(null);
    try {
      const res = await toggleFlagResult({
        experimentId,
        resultId,
        flagged: !currentFlagged,
      });
      if (!res.ok) {
        setActionError(res.error ?? "Failed to update flag");
        return;
      }
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleMakePrimary(resultId: string) {
    setActionError(null);
    setBusyId(resultId);
    try {
      const res = await setPrimaryResult({ experimentId, resultId });
      if (!res.ok) {
        setActionError(res.error ?? "Failed to switch primary result");
        return;
      }
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleSaveMissingContact(
    sampleId: string,
    measurementId: string,
    cellKey: string
  ) {
    setActionError(null);
    setBusyId(cellKey);
    try {
      const res = await setExpectation({
        experimentId,
        sampleId,
        measurementId,
        needed: true,
        contactId: selectedContactId || null,
      });
      if (!res.ok) {
        setActionError(res.error ?? "Failed to update cell contact");
        return;
      }
      setEditingContactCellKey(null);
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleMarkNotNeeded(
    sampleId: string,
    measurementId: string,
    contactId: string | null,
    cellKey: string
  ) {
    setActionError(null);
    setBusyId(cellKey);
    try {
      const res = await setExpectation({
        experimentId,
        sampleId,
        measurementId,
        needed: false,
        contactId,
      });
      if (!res.ok) {
        setActionError(res.error ?? "Failed to mark cell not needed");
        return;
      }
      setEditingContactCellKey(null);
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
              Confirmed values show with source file links; badges highlight pending, missing, or flagged cells (IST).
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="font-scientific text-muted-foreground">
              {sheet.counts.done} done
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
            {sheet.counts.not_needed > 0 ? (
              <span className="font-scientific text-muted-foreground">
                {sheet.counts.not_needed} not needed
              </span>
            ) : null}
          </div>
        </div>

        {actionError ? (
          <p
            className="rounded-md border border-[var(--status-missing-border)] bg-[var(--status-missing-bg)] px-3 py-2 text-xs text-[var(--status-missing-fg)]"
            role="alert"
          >
            {actionError}
          </p>
        ) : null}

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
            description='Click "Configure" in the experiment header to add samples individually or via batch paste.'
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
          <Table wrapperClassName="relative max-h-[70vh] w-full overflow-auto rounded-md border border-border">
            <TableHeader className="sticky top-0 z-20 bg-card shadow-[inset_0_-1px_0_var(--border)]">
              <TableRow className="bg-elevated/40 hover:bg-elevated/40">
                <TableHead className="sticky left-0 top-0 z-30 min-w-28 border-r border-border bg-card">
                  Sample
                </TableHead>
                <TableHead className="min-w-24">Vessel</TableHead>
                <TableHead className="min-w-36">Sampled at (IST)</TableHead>
                {sheet.columns.map((m) => (
                  <TableHead key={m.id} className="min-w-44">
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
                      "group/row",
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
                      const showBadge =
                        cell.status === "pending" ||
                        cell.status === "missing" ||
                        cell.status === "flagged";
                      const isEditingContact = editingContactCellKey === cellKey;
                      const isMenuOpen = openMenuCellKey === cellKey;

                      const sourceFile = primary?.upload_id
                        ? uploadMap.get(primary.upload_id)
                        : undefined;
                      const sourceLabel = sourceFile
                        ? `Open source file: ${sourceFile.filename}`
                        : "Open source file";

                      return (
                        <TableCell
                          key={m.id}
                          id={cellDomId}
                          className={cn(
                            "min-w-44 align-top transition-colors",
                            isCellHighlighted &&
                              "bg-[var(--status-pending-bg)] ring-1 ring-inset ring-[var(--status-pending-border)]"
                          )}
                        >
                          <div className="space-y-1.5">
                            {showBadge ? (
                              <div>
                                <StatusBadge status={cell.status} />
                              </div>
                            ) : null}

                            {primary ? (
                              <div className="space-y-1">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="font-scientific text-sm font-semibold text-foreground">
                                      {formatResultValue(cell)}
                                    </div>
                                    {primary.dilution !== 1 ? (
                                      <div className="font-scientific text-[11px] text-muted-foreground">
                                        Dilution {primary.dilution}&times;
                                        {primary.raw_value !== null
                                          ? ` (raw ${primary.raw_value})`
                                          : ""}
                                      </div>
                                    ) : null}
                                  </div>

                                  <div className="flex shrink-0 items-center gap-1">
                                    {primary.upload_id ? (
                                      <Tooltip content={sourceLabel} side="bottom">
                                        <Link
                                          href={`/review/${primary.upload_id}`}
                                          aria-label={sourceLabel}
                                          className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border bg-elevated/60 text-primary transition-colors hover:border-primary/50 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                        >
                                          <FileText
                                            className="h-3.5 w-3.5"
                                            aria-hidden="true"
                                          />
                                        </Link>
                                      </Tooltip>
                                    ) : null}

                                    {/* Touch & small-screen accessible action menu */}
                                    <div
                                      className="relative inline-flex sm:[@media(hover:hover)]:hidden"
                                      data-cell-menu
                                    >
                                      <button
                                        type="button"
                                        aria-haspopup="menu"
                                        aria-expanded={isMenuOpen}
                                        aria-label={`Actions for ${row.sample.label} ${m.name}`}
                                        onClick={() =>
                                          setOpenMenuCellKey(
                                            isMenuOpen ? null : cellKey
                                          )
                                        }
                                        className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border bg-elevated/60 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                      >
                                        <MoreHorizontal
                                          className="h-3.5 w-3.5"
                                          aria-hidden="true"
                                        />
                                      </button>
                                      {isMenuOpen ? (
                                        <div
                                          role="menu"
                                          aria-label={`Cell actions for ${row.sample.label} ${m.name}`}
                                          className="absolute right-0 top-full z-40 mt-1 min-w-36 rounded-md border border-border bg-card p-1 shadow-[var(--shadow-elevated)]"
                                        >
                                          <button
                                            type="button"
                                            role="menuitem"
                                            disabled={busyId === primary.id}
                                            onClick={() =>
                                              handleToggleFlag(
                                                primary.id,
                                                primary.flagged
                                              )
                                            }
                                            className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs text-foreground hover:bg-elevated focus-visible:bg-elevated focus-visible:outline-none"
                                          >
                                            <Flag
                                              className="h-3.5 w-3.5"
                                              aria-hidden="true"
                                            />
                                            <span>
                                              {primary.flagged
                                                ? "Unflag result"
                                                : "Flag result"}
                                            </span>
                                          </button>
                                          {cell.allResults.length > 1 ? (
                                            <button
                                              type="button"
                                              role="menuitem"
                                              onClick={() => {
                                                setExpandedCellKey(
                                                  isExpanded ? null : cellKey
                                                );
                                                setOpenMenuCellKey(null);
                                              }}
                                              className="flex w-full items-center rounded px-2.5 py-1.5 text-left text-xs text-foreground hover:bg-elevated focus-visible:bg-elevated focus-visible:outline-none"
                                            >
                                              {isExpanded
                                                ? "Hide alternatives"
                                                : `Show +${cell.allResults.length - 1} alt`}
                                            </button>
                                          ) : null}
                                        </div>
                                      ) : null}
                                    </div>
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                  {/* Desktop hover & keyboard focus Flag/Unflag */}
                                  <button
                                    type="button"
                                    disabled={busyId === primary.id}
                                    onClick={() =>
                                      handleToggleFlag(primary.id, primary.flagged)
                                    }
                                    aria-label={`${primary.flagged ? "Unflag" : "Flag"} ${m.name} for sample ${row.sample.label}`}
                                    className="hidden sm:[@media(hover:hover)]:inline-flex items-center gap-1 rounded px-1 py-0.5 text-[11px] text-muted-foreground underline underline-offset-2 opacity-0 transition-opacity hover:text-foreground group-hover/row:opacity-100 group-focus-within/row:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                  >
                                    {primary.flagged ? "Unflag" : "Flag"}
                                  </button>
                                  {cell.allResults.length > 1 ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExpandedCellKey(
                                          isExpanded ? null : cellKey
                                        )
                                      }
                                      className="font-scientific text-[11px] text-muted-foreground underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                    >
                                      {isExpanded
                                        ? "Hide alt"
                                        : `+${cell.allResults.length - 1} alt`}
                                    </button>
                                  ) : null}
                                </div>
                              </div>
                            ) : cell.status === "not_needed" ? (
                              <span className="text-[11px] text-muted-foreground">
                                Not needed
                              </span>
                            ) : cell.status === "blank" ? (
                              <span className="text-xs text-muted-foreground">—</span>
                            ) : null}

                            {cell.status === "missing" ||
                            cell.status === "pending" ||
                            cell.status === "flagged" ? (
                              <div>
                                <ContactDisplay contact={cell.contact} />
                              </div>
                            ) : null}

                            {/* Direct shortcut on missing cell: reassign contact or mark not needed */}
                            {cell.status === "missing" ? (
                              <div className="space-y-1.5 pt-0.5">
                                {!isEditingContact ? (
                                  <div className="flex flex-wrap items-center gap-2">
                                    {profiles.length > 0 ? (
                                      <button
                                        type="button"
                                        disabled={busyId === cellKey}
                                        onClick={() => {
                                          setEditingContactCellKey(cellKey);
                                          setSelectedContactId(
                                            cell.effectiveExpectation?.contact_id ??
                                              cell.contact.contactId ??
                                              ""
                                          );
                                        }}
                                        className="text-[11px] text-primary underline underline-offset-2 hover:text-primary/80"
                                      >
                                        Change contact
                                      </button>
                                    ) : null}
                                    <button
                                      type="button"
                                      disabled={busyId === cellKey}
                                      onClick={() =>
                                        handleMarkNotNeeded(
                                          row.sample.id,
                                          m.id,
                                          cell.effectiveExpectation?.contact_id ??
                                            null,
                                          cellKey
                                        )
                                      }
                                      className="text-[11px] text-muted-foreground underline underline-offset-2 hover:text-foreground"
                                    >
                                      Not needed
                                    </button>
                                  </div>
                                ) : (
                                  <div className="space-y-1.5 rounded border border-border bg-elevated/60 p-2">
                                    <select
                                      aria-label={`Contact for ${row.sample.label} ${m.name}`}
                                      value={selectedContactId}
                                      onChange={(e) =>
                                        setSelectedContactId(e.target.value)
                                      }
                                      className="h-7 w-full rounded border border-input bg-card px-2 text-xs text-foreground"
                                    >
                                      <option value="">Default / fallback</option>
                                      {profiles.map((p) => (
                                        <option key={p.id} value={p.id}>
                                          {p.name}
                                        </option>
                                      ))}
                                    </select>
                                    <div className="flex items-center gap-1.5">
                                      <Button
                                        type="button"
                                        size="sm"
                                        className="h-6 px-2 text-[11px]"
                                        disabled={busyId === cellKey}
                                        onClick={() =>
                                          handleSaveMissingContact(
                                            row.sample.id,
                                            m.id,
                                            cellKey
                                          )
                                        }
                                      >
                                        Save
                                      </Button>
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="ghost"
                                        className="h-6 px-2 text-[11px]"
                                        disabled={busyId === cellKey}
                                        onClick={() =>
                                          setEditingContactCellKey(null)
                                        }
                                      >
                                        Cancel
                                      </Button>
                                    </div>
                                  </div>
                                )}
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
        )}
      </CardContent>
    </Card>
  );
}
