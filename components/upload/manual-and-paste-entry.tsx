"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { Measurement, Sample } from "@/lib/db/types";
import { finalValue } from "@/lib/domain/dilution";
import { parsePastedResults } from "@/lib/parsers/paste";
import { confirmResults } from "@/server/actions/results";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export function ManualAndPasteEntry({
  experimentId,
  samples,
  measurements,
}: {
  experimentId: string;
  samples: Sample[];
  measurements: Measurement[];
}) {
  const router = useRouter();
  const [tab, setTab] = useState<"manual" | "paste">("manual");

  // Manual entry state
  const [sampleId, setSampleId] = useState(samples[0]?.id ?? "");
  const [measurementId, setMeasurementId] = useState(measurements[0]?.id ?? "");
  const [reading, setReading] = useState("");
  const [dilution, setDilution] = useState("1");
  const [unitOverride, setUnitOverride] = useState("");
  const [note, setNote] = useState("");

  // Paste entry state
  const [pasteText, setPasteText] = useState("");

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  const selectedMeasurement = measurements.find((m) => m.id === measurementId);
  const parsedRaw =
    reading.trim() && /^[+-]?(\d+\.?\d*|\.\d+)$/.test(reading.trim())
      ? Number(reading.trim())
      : null;
  const parsedDilution = Number(dilution) > 0 ? Number(dilution) : 1;
  const computed = finalValue(parsedRaw, parsedDilution);

  const pasteDrafts = useMemo(
    () => parsePastedResults(pasteText, samples, measurements),
    [pasteText, samples, measurements]
  );
  const validDrafts = pasteDrafts.filter((d) => !d.error && d.sampleId && d.measurementId);

  async function submitManual(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setStatus(null);

    if (!sampleId || !measurementId) {
      setError("Select both a sample and a measurement.");
      return;
    }

    const trimmed = reading.trim();
    if (!trimmed) {
      setError("Enter a reading value.");
      return;
    }

    const numeric = /^[+-]?(\d+\.?\d*|\.\d+)$/.test(trimmed)
      ? Number(trimmed)
      : null;
    const dil = Number(dilution);
    if (Number.isNaN(dil) || dil <= 0) {
      setError("Dilution must be a positive number.");
      return;
    }

    setSaving(true);
    try {
      const res = await confirmResults({
        experimentId,
        items: [
          {
            sampleId,
            measurementId,
            rawValue: numeric,
            valueText: numeric === null ? trimmed : null,
            dilution: dil,
            unit: unitOverride.trim() || selectedMeasurement?.unit || null,
            note: note.trim() || null,
          },
        ],
      });
      if (!res.ok) {
        setError(res.error ?? "Failed to save result");
        return;
      }
      setReading("");
      setNote("");
      setStatus("Confirmed result saved.");
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function submitPaste() {
    setError(null);
    setStatus(null);
    if (validDrafts.length === 0) {
      setError("No valid rows to confirm.");
      return;
    }

    setSaving(true);
    try {
      const res = await confirmResults({
        experimentId,
        items: validDrafts.map((d) => ({
          sampleId: d.sampleId!,
          measurementId: d.measurementId!,
          rawValue: d.rawValue,
          valueText: d.valueText,
          dilution: d.dilution,
          unit: d.unit,
          note: d.note,
        })),
      });
      if (!res.ok) {
        setError(res.error ?? "Failed to confirm pasted results");
        return;
      }
      setPasteText("");
      setStatus(`Confirmed ${res.count ?? validDrafts.length} result(s).`);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  if (samples.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>No samples yet</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            Add samples on the experiment page before entering results.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <Button
          type="button"
          variant={tab === "manual" ? "default" : "outline"}
          onClick={() => setTab("manual")}
        >
          Manual entry
        </Button>
        <Button
          type="button"
          variant={tab === "paste" ? "default" : "outline"}
          onClick={() => setTab("paste")}
        >
          Paste values (TSV / CSV)
        </Button>
      </div>

      {tab === "manual" ? (
        <Card>
          <CardHeader>
            <CardTitle>Enter confirmed result</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={submitManual} className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="res-sample">Sample</Label>
                <Select
                  id="res-sample"
                  value={sampleId}
                  onChange={(e) => setSampleId(e.target.value)}
                >
                  {samples.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                      {s.vessel ? ` (${s.vessel})` : ""}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="res-meas">Measurement</Label>
                <Select
                  id="res-meas"
                  value={measurementId}
                  onChange={(e) => setMeasurementId(e.target.value)}
                >
                  {measurements.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                      {m.unit ? ` (${m.unit})` : ""}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="res-val">Reading (or text e.g. ND)</Label>
                <Input
                  id="res-val"
                  required
                  value={reading}
                  onChange={(e) => setReading(e.target.value)}
                  placeholder="e.g. 0.45 or ND"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="res-dil">Dilution factor</Label>
                <Input
                  id="res-dil"
                  type="number"
                  step="any"
                  min="0.0001"
                  value={dilution}
                  onChange={(e) => setDilution(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="res-unit">Unit</Label>
                <Input
                  id="res-unit"
                  value={unitOverride}
                  onChange={(e) => setUnitOverride(e.target.value)}
                  placeholder={selectedMeasurement?.unit ?? "Optional"}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="res-note">Note</Label>
                <Input
                  id="res-note"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Optional note"
                />
              </div>

              <div className="flex items-center justify-between sm:col-span-3">
                <span className="text-sm text-muted-foreground">
                  Final value:{" "}
                  <strong>
                    {computed !== null
                      ? `${computed} ${unitOverride || selectedMeasurement?.unit || ""}`
                      : reading.trim() || "—"}
                  </strong>
                </span>
                <Button type="submit" disabled={saving}>
                  {saving ? "Saving..." : "Confirm result"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Paste spreadsheet rows</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-xs text-muted-foreground">
              Columns: <code>sample, measurement, value, dilution, unit, note</code> (header optional; tab or comma separated). Exact labels like <code>4.1</code> vs <code>4.10</code> are preserved; measurement aliases match automatically.
            </p>
            <Textarea
              rows={6}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder={"sample\tmeasurement\tvalue\tdilution\tnote\n4.1\tOD600\t0.42\t10\t10x diluted\n4.10\tGlucose\t14.2\t1\t"}
            />

            {pasteDrafts.length > 0 ? (
              <div className="space-y-3">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Line</TableHead>
                      <TableHead>Sample</TableHead>
                      <TableHead>Measurement</TableHead>
                      <TableHead>Raw</TableHead>
                      <TableHead>Dilution</TableHead>
                      <TableHead>Final</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pasteDrafts.map((row) => (
                      <TableRow key={row.lineNumber}>
                        <TableCell>{row.lineNumber}</TableCell>
                        <TableCell className="font-mono">{row.sampleLabel}</TableCell>
                        <TableCell>{row.measurementInput}</TableCell>
                        <TableCell>{row.rawValue ?? row.valueText ?? "—"}</TableCell>
                        <TableCell>{row.dilution}</TableCell>
                        <TableCell>
                          {row.computedValue !== null
                            ? `${row.computedValue} ${row.unit ?? ""}`
                            : row.valueText ?? "—"}
                        </TableCell>
                        <TableCell>
                          {row.error ? (
                            <span className="text-xs text-destructive">{row.error}</span>
                          ) : (
                            <Badge variant="secondary">Ready</Badge>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>

                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">
                    {validDrafts.length} of {pasteDrafts.length} row(s) ready to confirm
                  </span>
                  <Button
                    type="button"
                    disabled={saving || validDrafts.length === 0}
                    onClick={submitPaste}
                  >
                    {saving
                      ? "Confirming..."
                      : `Confirm ${validDrafts.length} row(s)`}
                  </Button>
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>
      )}

      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      {status ? <p className="text-sm text-emerald-700">{status}</p> : null}
    </div>
  );
}
