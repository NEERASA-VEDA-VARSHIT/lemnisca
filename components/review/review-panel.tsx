"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type {
  Measurement,
  ResultRow,
  Sample,
  SuggestionItemPayload,
  SuggestionRow,
  UploadRow,
} from "@/lib/db/types";
import { finalValue } from "@/lib/domain/dilution";
import { formatIst } from "@/lib/domain/time";
import {
  confirmUploadFileOnly,
  confirmUploadSuggestions,
  finalizeUpload,
  getOriginalDownloadUrl,
  markUploadUnsorted,
  reparseUpload,
  retryAiExtraction,
} from "@/server/actions/uploads";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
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

interface EditableRow extends SuggestionItemPayload {
  readingInput: string;
  dilutionInput: string;
  unitInput: string;
  noteInput: string;
  isManual?: boolean;
}

function makeBlankRow(rowIndex: number): EditableRow {
  return {
    rowIndex,
    sourceLocation: `Manual entry #${rowIndex}`,
    extractedSampleLabel: null,
    extractedMeasurement: null,
    rawValue: null,
    valueText: null,
    dilution: 1,
    unit: null,
    note: null,
    proposedSampleId: null,
    proposedMeasurementId: null,
    warnings: [],
    decision: "confirm",
    readingInput: "",
    dilutionInput: "1",
    unitInput: "",
    noteInput: "",
    isManual: true,
  };
}

export function ReviewPanel({
  upload,
  samples,
  measurements,
  suggestion,
  confirmedResults,
  duplicateUploads,
  previewUrl,
  aiEnabled,
}: {
  upload: UploadRow;
  samples: Sample[];
  measurements: Measurement[];
  suggestion: SuggestionRow | null;
  confirmedResults: ResultRow[];
  duplicateUploads: UploadRow[];
  previewUrl?: string | null;
  aiEnabled?: boolean;
}) {
  const router = useRouter();
  const payload = suggestion?.payload ?? null;

  const [selectedSheet, setSelectedSheet] = useState(
    payload?.selectedSheet ?? payload?.sheetNames?.[0] ?? ""
  );
  const [mapping, setMapping] = useState({
    sampleCol: payload?.mapping?.sampleCol ?? 0,
    measurementCol: payload?.mapping?.measurementCol ?? 1,
    valueCol: payload?.mapping?.valueCol ?? 2,
    dilutionCol: payload?.mapping?.dilutionCol ?? null,
    unitCol: payload?.mapping?.unitCol ?? null,
    noteCol: payload?.mapping?.noteCol ?? null,
  });

  const isConfirmed = upload.state === "confirmed";
  const canEditRows = !isConfirmed && upload.state !== "uploading";

  const [rows, setRows] = useState<EditableRow[]>(() => {
    const existing = payload?.items ?? [];
    if (existing.length > 0) {
      return existing.map((item) => ({
        ...item,
        readingInput:
          item.rawValue !== null ? String(item.rawValue) : item.valueText ?? "",
        dilutionInput: String(item.dilution ?? 1),
        unitInput: item.unit ?? "",
        noteInput: item.note ?? "",
      }));
    }
    return canEditRows ? [makeBlankRow(1)] : [];
  });

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const sampleMap = new Map(samples.map((s) => [s.id, s]));
  const measMap = new Map(measurements.map((m) => [m.id, m]));

  async function handleDownloadOriginal() {
    setError(null);
    const res = await getOriginalDownloadUrl({ uploadId: upload.id });
    if (!res.ok || !res.url) {
      setError(res.error ?? "Could not generate download URL");
      return;
    }
    window.open(res.url, "_blank", "noopener,noreferrer");
  }

  async function handleReparse() {
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const res = await reparseUpload({
        uploadId: upload.id,
        requestedSheet: selectedSheet || undefined,
        mapping: payload?.headers ? mapping : undefined,
      });
      if (!res.ok) {
        setError(res.error ?? "Re-parse failed");
        return;
      }
      setMessage("Suggestions refreshed from original file.");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleRetryFinalize() {
    setError(null);
    setBusy(true);
    try {
      const res = await finalizeUpload({ uploadId: upload.id });
      if (!res.ok) setError(res.error ?? "Retry failed");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleRetryAi() {
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const res = await retryAiExtraction({ uploadId: upload.id });
      if (!res.ok) {
        setError(res.error ?? "AI extraction failed");
      } else {
        setMessage("AI extraction refreshed from original file.");
      }
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleMarkUnsorted() {
    setError(null);
    setBusy(true);
    try {
      const res = await markUploadUnsorted({ uploadId: upload.id });
      if (!res.ok) {
        setError(res.error ?? "Could not mark unsorted");
        return;
      }
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmFileOnly() {
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const res = await confirmUploadFileOnly({ uploadId: upload.id });
      if (!res.ok) {
        setError(res.error ?? "Could not confirm upload");
        return;
      }
      setMessage("File marked confirmed.");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  function updateRow(idx: number, patch: Partial<EditableRow>) {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  }

  function handleAddRow() {
    setRows((prev) => {
      const nextIndex =
        prev.reduce((max, r) => Math.max(max, r.rowIndex), 0) + 1;
      return [...prev, makeBlankRow(nextIndex)];
    });
  }

  function handleRemoveRow(idx: number) {
    setRows((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleConfirm() {
    setError(null);
    setMessage(null);

    const selected = rows.filter((r) => r.decision === "confirm");
    if (selected.length === 0) {
      setError("Mark at least one row as Confirm.");
      return;
    }

    const items = [];
    for (const r of selected) {
      if (!r.proposedSampleId || !r.proposedMeasurementId) {
        setError(
          `${r.sourceLocation}: choose both a sample and a measurement before confirming.`
        );
        return;
      }
      const trimmed = r.readingInput.trim();
      if (!trimmed) {
        setError(`${r.sourceLocation}: reading cannot be empty.`);
        return;
      }
      const rawValue = /^[+-]?(\d+\.?\d*|\.\d+)$/.test(trimmed)
        ? Number(trimmed)
        : null;
      const dilution = Number(r.dilutionInput);
      if (Number.isNaN(dilution) || dilution <= 0) {
        setError(`${r.sourceLocation}: dilution must be > 0.`);
        return;
      }

      items.push({
        sampleId: r.proposedSampleId,
        measurementId: r.proposedMeasurementId,
        rawValue,
        valueText: rawValue === null ? trimmed : null,
        dilution,
        unit: r.unitInput.trim() || null,
        note: r.noteInput.trim() || null,
        sourceLocation: r.sourceLocation,
      });
    }

    setBusy(true);
    try {
      const res = await confirmUploadSuggestions({
        uploadId: upload.id,
        experimentId: upload.experiment_id,
        items,
      });
      if (!res.ok) {
        setError(res.error ?? "Failed to confirm results");
        return;
      }
      setMessage(`Confirmed ${res.count ?? items.length} result(s).`);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  // isConfirmed is computed above for initial editable rows

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Left: Original File & Metadata */}
        <Card className="lg:col-span-1">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle>Original file</CardTitle>
              <Badge variant="outline">{upload.state}</Badge>
            </div>
            <CardDescription>{upload.filename}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div>
              <span className="text-muted-foreground">Size: </span>
              {upload.size_bytes !== null
                ? `${upload.size_bytes.toLocaleString()} bytes`
                : "Pending"}
            </div>
            <div>
              <span className="text-muted-foreground">MIME: </span>
              {upload.mime || "unknown"}
            </div>
            <div className="break-all">
              <span className="text-muted-foreground">SHA-256: </span>
              <span className="font-mono">{upload.sha256 ?? "Pending"}</span>
            </div>
            <div>
              <span className="text-muted-foreground">Uploaded: </span>
              {formatIst(upload.created_at)}
            </div>

            {duplicateUploads.length > 0 ? (
              <div className="rounded border border-amber-300 bg-amber-50 p-2 text-amber-900">
                Duplicate SHA-256 also present in:{" "}
                {duplicateUploads.map((d) => d.filename).join(", ")}
              </div>
            ) : null}

            {upload.error ? (
              <div className="rounded border border-red-200 bg-red-50 p-2 text-red-900">
                Parser note: {upload.error}
              </div>
            ) : null}

            <div className="flex flex-wrap gap-2 pt-2">
              {upload.state !== "uploading" ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleDownloadOriginal}
                >
                  Download original
                </Button>
              ) : null}
              {upload.state === "uploading" || upload.state === "failed" ? (
                <Button
                  type="button"
                  size="sm"
                  disabled={busy}
                  onClick={handleRetryFinalize}
                >
                  Retry finalization
                </Button>
              ) : null}
              {!isConfirmed &&
              upload.state !== "uploading" &&
              /\.(pdf|png|jpe?g)$/i.test(upload.filename) ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy || !aiEnabled}
                  onClick={handleRetryAi}
                  title={
                    aiEnabled
                      ? "Run or retry AI extraction on this document"
                      : "AI_ENABLED=false"
                  }
                >
                  {suggestion?.payload.kind === "ai_extracted"
                    ? "Retry AI extraction"
                    : "Run AI extraction"}
                </Button>
              ) : null}
              {canEditRows ? (
                <Button
                  type="button"
                  size="sm"
                  disabled={busy}
                  onClick={handleConfirmFileOnly}
                >
                  Confirm file (no values)
                </Button>
              ) : null}
              {!isConfirmed && upload.state !== "unsorted" ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={handleMarkUnsorted}
                >
                  Mark unsorted
                </Button>
              ) : null}
              <Button asChild size="sm" variant="secondary">
                <Link href={`/experiments/${upload.experiment_id}/upload`}>
                  Manual entry
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Right: Mapping / ARW Metadata / Parsed Preview */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Source inspection</CardTitle>
            <CardDescription>
              Original file stays untouched. Adjust sheet or column mapping to regenerate suggestions.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {payload?.documentSummary ? (
              <div className="space-y-2 rounded border bg-muted/30 p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary">AI draft</Badge>
                  {suggestion?.model ? (
                    <span className="text-xs text-muted-foreground">
                      {suggestion.model}
                      {payload.promptVersion ? ` · ${payload.promptVersion}` : ""}
                    </span>
                  ) : null}
                </div>
                <p>{payload.documentSummary}</p>
                {payload.unresolvedQuestions && payload.unresolvedQuestions.length > 0 ? (
                  <ul className="list-disc pl-5 text-xs text-amber-900">
                    {payload.unresolvedQuestions.map((q, idx) => (
                      <li key={idx}>{q}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : null}

            {previewUrl ? (
              <div className="overflow-hidden rounded border bg-muted/20">
                {/\.pdf$/i.test(upload.filename) ? (
                  <iframe
                    src={previewUrl}
                    title={`Preview of ${upload.filename}`}
                    className="h-96 w-full"
                  />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={previewUrl}
                    alt={upload.filename}
                    className="max-h-96 w-full object-contain"
                  />
                )}
              </div>
            ) : null}

            {payload?.note ? (
              <p className="rounded border bg-muted/40 p-3 text-sm">{payload.note}</p>
            ) : null}

            {payload?.arwMeta ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>ARW Header Field</TableHead>
                    <TableHead>Value</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {Object.entries(payload.arwMeta).map(([k, v]) => (
                    <TableRow key={k}>
                      <TableCell className="font-medium">{k}</TableCell>
                      <TableCell className="font-mono text-xs">{v}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : null}

            {payload?.headers && !isConfirmed ? (
              <div className="grid gap-3 sm:grid-cols-3">
                {payload.sheetNames && payload.sheetNames.length > 0 ? (
                  <div className="space-y-1">
                    <Label htmlFor="map-sheet">Worksheet</Label>
                    <Select
                      id="map-sheet"
                      value={selectedSheet}
                      onChange={(e) => setSelectedSheet(e.target.value)}
                    >
                      {payload.sheetNames.map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </Select>
                  </div>
                ) : null}
                <div className="space-y-1">
                  <Label htmlFor="map-sample">Sample column</Label>
                  <Select
                    id="map-sample"
                    value={String(mapping.sampleCol)}
                    onChange={(e) =>
                      setMapping((m) => ({ ...m, sampleCol: Number(e.target.value) }))
                    }
                  >
                    {payload.headers.map((h, i) => (
                      <option key={`${h}-${i}`} value={i}>
                        {h}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="map-meas">Measurement column</Label>
                  <Select
                    id="map-meas"
                    value={String(mapping.measurementCol)}
                    onChange={(e) =>
                      setMapping((m) => ({
                        ...m,
                        measurementCol: Number(e.target.value),
                      }))
                    }
                  >
                    {payload.headers.map((h, i) => (
                      <option key={`${h}-${i}`} value={i}>
                        {h}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="map-val">Value column</Label>
                  <Select
                    id="map-val"
                    value={String(mapping.valueCol)}
                    onChange={(e) =>
                      setMapping((m) => ({ ...m, valueCol: Number(e.target.value) }))
                    }
                  >
                    {payload.headers.map((h, i) => (
                      <option key={`${h}-${i}`} value={i}>
                        {h}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="map-dil">Dilution column</Label>
                  <Select
                    id="map-dil"
                    value={mapping.dilutionCol === null ? "" : String(mapping.dilutionCol)}
                    onChange={(e) =>
                      setMapping((m) => ({
                        ...m,
                        dilutionCol: e.target.value === "" ? null : Number(e.target.value),
                      }))
                    }
                  >
                    <option value="">None (default 1)</option>
                    {payload.headers.map((h, i) => (
                      <option key={`${h}-${i}`} value={i}>
                        {h}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="flex items-end">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy}
                    onClick={handleReparse}
                  >
                    Re-parse mapping
                  </Button>
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>

      {isConfirmed ? (
        <Card>
          <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>
                {confirmedResults.length > 0
                  ? `Confirmed results from this upload (${confirmedResults.length})`
                  : "Upload confirmed (provenance file)"}
              </CardTitle>
              {confirmedResults.length === 0 ? (
                <CardDescription>
                  Original file reviewed and marked confirmed with no numeric sheet values attached.
                </CardDescription>
              ) : null}
            </div>
            <Button asChild size="sm" variant="outline">
              <Link href={`/experiments/${upload.experiment_id}?view=files`}>
                Back to experiment files
              </Link>
            </Button>
          </CardHeader>
          {confirmedResults.length > 0 ? (
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Sample</TableHead>
                    <TableHead>Measurement</TableHead>
                    <TableHead>Confirmed value</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {confirmedResults.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="font-mono">
                        {sampleMap.get(r.sample_id)?.label ?? r.sample_id}
                      </TableCell>
                      <TableCell>
                        {measMap.get(r.measurement_id)?.name ?? r.measurement_id}
                      </TableCell>
                      <TableCell className="font-medium">
                        {r.value !== null
                          ? `${r.value} ${r.unit ?? ""}`
                          : r.value_text ?? "—"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          ) : null}
        </Card>
      ) : canEditRows ? (
        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>Review &amp; enter results ({rows.length})</CardTitle>
              <CardDescription>
                {payload?.items && payload.items.length > 0
                  ? "Edit any field below and click Confirm values, or confirm the file without adding sheet values."
                  : "Optional: enter calibrated readings below and click Confirm values, or click Confirm file (no values) to mark this raw file confirmed immediately."}
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={handleConfirmFileOnly}
              >
                Confirm file (no values)
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={handleAddRow}
              >
                + Add row
              </Button>
              <Button
                type="button"
                disabled={busy || rows.length === 0}
                onClick={handleConfirm}
              >
                {busy ? "Confirming..." : "Confirm values"}
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Source</TableHead>
                  <TableHead>Sample</TableHead>
                  <TableHead>Measurement</TableHead>
                  <TableHead>Raw</TableHead>
                  <TableHead>Dilution</TableHead>
                  <TableHead>Unit</TableHead>
                  <TableHead>Final</TableHead>
                  <TableHead>Warnings</TableHead>
                  <TableHead>Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r, idx) => {
                  const num = /^[+-]?(\d+\.?\d*|\.\d+)$/.test(r.readingInput.trim())
                    ? Number(r.readingInput.trim())
                    : null;
                  const dil = Number(r.dilutionInput) > 0 ? Number(r.dilutionInput) : 1;
                  const fin = finalValue(num, dil);
                  return (
                    <TableRow key={`${r.rowIndex}-${idx}`}>
                      <TableCell className="text-xs text-muted-foreground">
                        <div>{r.sourceLocation}</div>
                        {r.evidence ? (
                          <div className="mt-1 italic text-[11px]">
                            &ldquo;{r.evidence}&rdquo;
                          </div>
                        ) : null}
                        {typeof r.confidence === "number" ? (
                          <div className="mt-0.5 text-[10px]">
                            conf {(r.confidence * 100).toFixed(0)}%
                          </div>
                        ) : null}
                      </TableCell>
                      <TableCell className="min-w-36">
                        <div className="mb-1 text-[11px] text-muted-foreground">
                          Extracted: <span className="font-mono">{r.extractedSampleLabel ?? "—"}</span>
                        </div>
                        <Select
                          value={r.proposedSampleId ?? ""}
                          onChange={(e) =>
                            updateRow(idx, {
                              proposedSampleId: e.target.value || null,
                            })
                          }
                        >
                          <option value="">Select sample...</option>
                          {samples.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.label}
                            </option>
                          ))}
                        </Select>
                      </TableCell>
                      <TableCell className="min-w-36">
                        <div className="mb-1 text-[11px] text-muted-foreground">
                          Extracted: {r.extractedMeasurement ?? "—"}
                        </div>
                        <Select
                          value={r.proposedMeasurementId ?? ""}
                          onChange={(e) => {
                            const prevMeas = r.proposedMeasurementId
                              ? measMap.get(r.proposedMeasurementId)
                              : null;
                            const nextMeas = measMap.get(e.target.value);
                            const prevDefault = prevMeas?.unit ?? "";
                            const shouldSyncUnit =
                              !r.unitInput || r.unitInput === prevDefault;
                            updateRow(idx, {
                              proposedMeasurementId: e.target.value || null,
                              unitInput: shouldSyncUnit
                                ? nextMeas?.unit ?? ""
                                : r.unitInput,
                            });
                          }}
                        >
                          <option value="">Select measurement...</option>
                          {measurements.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name}
                            </option>
                          ))}
                        </Select>
                      </TableCell>
                      <TableCell className="min-w-28">
                        <Input
                          aria-label={`Raw value for ${r.sourceLocation}`}
                          placeholder="Enter value"
                          value={r.readingInput}
                          onChange={(e) =>
                            updateRow(idx, { readingInput: e.target.value })
                          }
                        />
                      </TableCell>
                      <TableCell className="min-w-20">
                        <Input
                          aria-label={`Dilution for ${r.sourceLocation}`}
                          type="number"
                          step="any"
                          min="0.0001"
                          value={r.dilutionInput}
                          onChange={(e) =>
                            updateRow(idx, { dilutionInput: e.target.value })
                          }
                        />
                      </TableCell>
                      <TableCell className="min-w-24">
                        <Input
                          aria-label={`Unit for ${r.sourceLocation}`}
                          placeholder="Unit"
                          value={r.unitInput}
                          onChange={(e) =>
                            updateRow(idx, { unitInput: e.target.value })
                          }
                        />
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs font-medium">
                        {fin !== null
                          ? `${fin} ${r.unitInput}`
                          : r.readingInput || "—"}
                      </TableCell>
                      <TableCell className="max-w-44 text-xs text-[var(--status-pending-fg)]">
                        {r.warnings.length > 0 ? r.warnings.join("; ") : "—"}
                      </TableCell>
                      <TableCell className="min-w-32">
                        <div className="flex items-center gap-1.5">
                          <Select
                            aria-label={`Decision for ${r.sourceLocation}`}
                            value={r.decision}
                            onChange={(e) =>
                              updateRow(idx, {
                                decision: e.target.value as "confirm" | "skip",
                              })
                            }
                          >
                            <option value="confirm">Include</option>
                            <option value="skip">Skip</option>
                          </Select>
                          {r.isManual && rows.length > 1 ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => handleRemoveRow(idx)}
                              aria-label={`Remove ${r.sourceLocation}`}
                            >
                              ×
                            </Button>
                          ) : null}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      ) : null}

      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      {message ? <p className="text-sm text-emerald-700">{message}</p> : null}
    </div>
  );
}
