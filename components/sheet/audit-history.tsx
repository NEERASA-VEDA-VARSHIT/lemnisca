"use client";

import { useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  History,
  Search,
} from "lucide-react";
import type {
  AuditLogRow,
  Experiment,
  Measurement,
  Profile,
  Sample,
  UploadRow,
} from "@/lib/db/types";
import { formatIst } from "@/lib/domain/time";
import { Badge } from "@/components/ui/badge";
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

function describeAuditOp(row: AuditLogRow): "INSERT" | "UPDATE" | "DELETE" {
  if (!row.old && row.new) return "INSERT";
  if (row.old && !row.new) return "DELETE";
  return "UPDATE";
}

function actionVariant(
  op: "INSERT" | "UPDATE" | "DELETE"
): "success" | "info" | "danger" {
  if (op === "INSERT") return "success";
  if (op === "DELETE") return "danger";
  return "info";
}

function summarizeChange(row: AuditLogRow): string {
  const op = describeAuditOp(row);
  if (op === "INSERT" && row.new) {
    const keys = Object.keys(row.new).filter(
      (k) => !["id", "created_at", "created_by", "extra"].includes(k)
    );
    return keys
      .slice(0, 5)
      .map((k) => `${k}=${JSON.stringify(row.new?.[k])}`)
      .join(", ");
  }
  if (op === "DELETE" && row.old) {
    return `Removed ${row.table_name ?? "record"}`;
  }
  if (row.old && row.new) {
    const changed = Object.keys(row.new).filter(
      (k) => JSON.stringify(row.old?.[k]) !== JSON.stringify(row.new?.[k])
    );
    if (changed.length === 0) return "No field diff";
    return changed
      .map(
        (k) =>
          `${k}: ${JSON.stringify(row.old?.[k])} -> ${JSON.stringify(row.new?.[k])}`
      )
      .join("; ");
  }
  return "—";
}

export function AuditHistory({
  logs,
  profiles,
  experiment,
  samples = [],
  measurements = [],
  uploads = [],
}: {
  logs: AuditLogRow[];
  profiles: Profile[];
  experiment?: Experiment;
  samples?: Sample[];
  measurements?: Measurement[];
  uploads?: UploadRow[];
}) {
  const [query, setQuery] = useState("");
  const [actionFilter, setActionFilter] = useState<"all" | "INSERT" | "UPDATE" | "DELETE">(
    "all"
  );
  const [tableFilter, setTableFilter] = useState("all");
  const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set());
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const profileMap = useMemo(
    () => new Map(profiles.map((p) => [p.id, p])),
    [profiles]
  );
  const sampleMap = useMemo(
    () => new Map(samples.map((s) => [s.id, s])),
    [samples]
  );
  const measMap = useMemo(
    () => new Map(measurements.map((m) => [m.id, m])),
    [measurements]
  );
  const uploadMap = useMemo(
    () => new Map(uploads.map((u) => [u.id, u])),
    [uploads]
  );

  const tableOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of logs) {
      if (r.table_name) set.add(r.table_name);
    }
    return Array.from(set).sort();
  }, [logs]);

  function resolveTargetLabel(row: AuditLogRow): string {
    const payload = row.new ?? row.old ?? {};
    const table = row.table_name ?? "record";

    if (table === "experiments") {
      const code = typeof payload.code === "string" ? payload.code : experiment?.code;
      const name = typeof payload.name === "string" ? payload.name : experiment?.name;
      return code ? `${code}${name ? ` — ${name}` : ""}` : name ?? "Experiment";
    }
    if (table === "samples") {
      const s = row.record_id ? sampleMap.get(row.record_id) : undefined;
      const lbl = typeof payload.label === "string" ? payload.label : s?.label;
      return lbl ? `Sample ${lbl}` : "Sample";
    }
    if (table === "uploads") {
      const u = row.record_id ? uploadMap.get(row.record_id) : undefined;
      const fname =
        typeof payload.filename === "string" ? payload.filename : u?.filename;
      return fname ? `Upload: ${fname}` : "Upload";
    }
    if (table === "results") {
      const sampId =
        typeof payload.sample_id === "string" ? payload.sample_id : null;
      const measId =
        typeof payload.measurement_id === "string"
          ? payload.measurement_id
          : null;
      const sLabel = sampId ? sampleMap.get(sampId)?.label : null;
      const mName = measId ? measMap.get(measId)?.name : null;
      if (sLabel && mName) return `Result · ${sLabel} · ${mName}`;
      if (sLabel) return `Result · ${sLabel}`;
      return "Result";
    }
    if (table === "expectations") {
      const measId =
        typeof payload.measurement_id === "string"
          ? payload.measurement_id
          : null;
      const sampId =
        typeof payload.sample_id === "string" ? payload.sample_id : null;
      const mName = measId ? measMap.get(measId)?.name : null;
      const sLabel = sampId ? sampleMap.get(sampId)?.label : null;
      return `Expectation${mName ? ` · ${mName}` : ""}${sLabel ? ` (${sLabel})` : ""}`;
    }
    if (table === "comments") {
      return "Experiment comment";
    }
    if (typeof payload.name === "string") return payload.name;
    return table;
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return logs.filter((row) => {
      const op = describeAuditOp(row);
      if (actionFilter !== "all" && op !== actionFilter) return false;
      if (tableFilter !== "all" && row.table_name !== tableFilter) return false;
      if (!q) return true;

      const actorName = row.user_id ? profileMap.get(row.user_id)?.name ?? "" : "";
      const target = resolveTargetLabel(row);
      const summary = summarizeChange(row);
      return (
        actorName.toLowerCase().includes(q) ||
        target.toLowerCase().includes(q) ||
        summary.toLowerCase().includes(q) ||
        (row.record_id ?? "").toLowerCase().includes(q) ||
        (row.user_id ?? "").toLowerCase().includes(q) ||
        (row.table_name ?? "").toLowerCase().includes(q)
      );
    });
  }, [logs, actionFilter, tableFilter, query, profileMap, sampleMap, measMap, uploadMap, experiment]);

  function toggleExpand(id: number) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function copyUuid(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 1500);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  }

  return (
    <Card id="experiment-audit">
      <CardHeader className="space-y-4">
        <div className="space-y-1">
          <CardTitle>Audit history ({logs.length})</CardTitle>
          <CardDescription>
            Append-only database trigger log. Human-readable labels appear alongside preserved original UUIDs and raw event payloads.
          </CardDescription>
        </div>

        {logs.length > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex w-full flex-wrap items-center gap-2.5 sm:w-auto">
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search user, target, UUID, or diff..."
                  aria-label="Filter audit logs"
                  className="pl-9"
                />
              </div>
              <div className="w-full sm:w-40">
                <Select
                  aria-label="Filter by table"
                  value={tableFilter}
                  onChange={(e) => setTableFilter(e.target.value)}
                >
                  <option value="all">All tables</option>
                  {tableOptions.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="w-full sm:w-36">
                <Select
                  aria-label="Filter by action"
                  value={actionFilter}
                  onChange={(e) =>
                    setActionFilter(
                      e.target.value as "all" | "INSERT" | "UPDATE" | "DELETE"
                    )
                  }
                >
                  <option value="all">All actions</option>
                  <option value="INSERT">INSERT</option>
                  <option value="UPDATE">UPDATE</option>
                  <option value="DELETE">DELETE</option>
                </Select>
              </div>
            </div>
            <span className="font-scientific text-xs text-muted-foreground">
              Showing {filtered.length} of {logs.length} event{logs.length === 1 ? "" : "s"}
            </span>
          </div>
        ) : null}
      </CardHeader>

      <CardContent>
        {logs.length === 0 ? (
          <EmptyState
            icon={<History className="h-5 w-5" />}
            title="No audit events recorded yet"
            description="Changes to samples, results, uploads, expectations, and comments appear here automatically."
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            title="No matching audit events"
            action={
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setQuery("");
                  setActionFilter("all");
                  setTableFilter("all");
                }}
              >
                Reset audit filters
              </Button>
            }
          />
        ) : (
          <div className="divide-y divide-border rounded-md border border-border">
            {filtered.map((row) => {
              const actor = row.user_id ? profileMap.get(row.user_id) : null;
              const op = describeAuditOp(row);
              const expanded = expandedIds.has(row.id);
              const targetLabel = resolveTargetLabel(row);
              const changeText = summarizeChange(row);

              return (
                <div key={row.id} className="min-w-0 space-y-2 p-3.5 text-xs">
                  <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          variant={actionVariant(op)}
                          className="font-scientific text-[10px]"
                        >
                          {op}
                        </Badge>
                        <Badge variant="outline" className="font-scientific text-[11px]">
                          {row.table_name ?? "record"}
                        </Badge>
                        <span className="break-words text-sm font-medium text-foreground">
                          {targetLabel}
                        </span>
                      </div>

                      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
                        <span>
                          Actor:{" "}
                          <strong className="font-medium text-foreground">
                            {actor?.name ?? (row.user_id ? "Member" : "System")}
                          </strong>
                        </span>
                        {row.user_id ? (
                          <button
                            type="button"
                            onClick={() => copyUuid(`user-${row.id}`, row.user_id!)}
                            title={`Copy actor UUID: ${row.user_id}`}
                            className="font-scientific inline-flex max-w-full items-center gap-1 rounded border border-border bg-elevated/50 px-1.5 py-0.5 text-[10px] hover:text-foreground"
                          >
                            <span className="truncate">actor:{row.user_id}</span>
                            {copiedKey === `user-${row.id}` ? (
                              <Check className="h-2.5 w-2.5 shrink-0 text-[var(--status-done-fg)]" />
                            ) : (
                              <Copy className="h-2.5 w-2.5 shrink-0" />
                            )}
                          </button>
                        ) : null}
                        {row.record_id ? (
                          <button
                            type="button"
                            onClick={() =>
                              copyUuid(`rec-${row.id}`, row.record_id!)
                            }
                            title={`Copy record UUID: ${row.record_id}`}
                            className="font-scientific inline-flex max-w-full items-center gap-1 rounded border border-border bg-elevated/50 px-1.5 py-0.5 text-[10px] hover:text-foreground"
                          >
                            <span className="truncate">record:{row.record_id}</span>
                            {copiedKey === `rec-${row.id}` ? (
                              <Check className="h-2.5 w-2.5 shrink-0 text-[var(--status-done-fg)]" />
                            ) : (
                              <Copy className="h-2.5 w-2.5 shrink-0" />
                            )}
                          </button>
                        ) : null}
                      </div>

                      <p className="font-scientific [overflow-wrap:anywhere] text-muted-foreground">
                        {changeText}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <span className="font-scientific text-[11px] text-muted-foreground">
                        {formatIst(row.at)}
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => toggleExpand(row.id)}
                        className="h-7 px-2 text-xs"
                      >
                        {expanded ? (
                          <>
                            <ChevronUp className="h-3.5 w-3.5" />
                            <span>Hide</span>
                          </>
                        ) : (
                          <>
                            <ChevronDown className="h-3.5 w-3.5" />
                            <span>Details</span>
                          </>
                        )}
                      </Button>
                    </div>
                  </div>

                  {expanded ? (
                    <div className="grid gap-3 rounded-md border border-border bg-elevated/40 p-3 sm:grid-cols-2">
                      <div className="min-w-0">
                        <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                          Previous (old)
                        </div>
                        <pre className="font-scientific max-h-48 overflow-auto rounded border border-border bg-card p-2 text-[11px] text-foreground">
                          {row.old ? JSON.stringify(row.old, null, 2) : "null"}
                        </pre>
                      </div>
                      <div className="min-w-0">
                        <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                          New (new)
                        </div>
                        <pre className="font-scientific max-h-48 overflow-auto rounded border border-border bg-card p-2 text-[11px] text-foreground">
                          {row.new ? JSON.stringify(row.new, null, 2) : "null"}
                        </pre>
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
