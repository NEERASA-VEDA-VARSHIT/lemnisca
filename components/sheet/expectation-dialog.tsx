"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { useRouter } from "next/navigation";
import type { ExpectationRow, Measurement, Profile, Sample } from "@/lib/db/types";
import { deleteExpectation, setExpectation } from "@/server/actions/expectations";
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
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";

export function ExpectationDialog({
  experimentId,
  samples,
  measurements,
  expectations,
  profiles,
  defaultOpen = false,
}: {
  experimentId: string;
  samples: Sample[];
  measurements: Measurement[];
  expectations: ExpectationRow[];
  profiles: Profile[];
  defaultOpen?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(defaultOpen);
  const [measurementId, setMeasurementId] = useState(measurements[0]?.id ?? "");
  const [sampleId, setSampleId] = useState<string>("");
  const [needed, setNeeded] = useState<"true" | "false">("true");
  const [contactId, setContactId] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const sampleMap = new Map(samples.map((s) => [s.id, s]));
  const measMap = new Map(measurements.map((m) => [m.id, m]));
  const profileMap = new Map(profiles.map((p) => [p.id, p]));

  async function onSave(e: React.FormEvent) {
    e.preventDefault();
    if (!measurementId) return;
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const res = await setExpectation({
        experimentId,
        sampleId: sampleId || null,
        measurementId,
        needed: needed === "true",
        contactId: contactId || null,
      });
      if (!res.ok) {
        setError(res.error ?? "Failed to save expectation");
        return;
      }
      setMessage("Expectation saved.");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function onRemove(expectationId: string) {
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const res = await deleteExpectation({ experimentId, expectationId });
      if (!res.ok) {
        setError(res.error ?? "Failed to remove expectation");
        return;
      }
      setMessage("Expectation removed.");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <CardTitle>
            Expected measurements and contacts ({expectations.length})
          </CardTitle>
          <CardDescription>
            Mark measurements as expected across the whole experiment or override individual samples. Unconfigured measurements stay Blank.
          </CardDescription>
        </div>

        <Button
          type="button"
          size="sm"
          variant="outline"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? (
            <>
              <ChevronUp className="h-4 w-4" />
              <span>Hide expectations</span>
            </>
          ) : (
            <>
              <ChevronDown className="h-4 w-4" />
              <span>Show expectations</span>
            </>
          )}
        </Button>
      </CardHeader>

      {open ? (
        <CardContent className="space-y-4">
          <form onSubmit={onSave} className="grid gap-4 sm:grid-cols-5">
            <div className="space-y-1.5">
              <Label htmlFor="exp-meas">Measurement</Label>
              <Select
                id="exp-meas"
                value={measurementId}
                onChange={(e) => setMeasurementId(e.target.value)}
              >
                {measurements.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.due_hours}h)
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="exp-scope">Scope</Label>
              <Select
                id="exp-scope"
                value={sampleId}
                onChange={(e) => setSampleId(e.target.value)}
              >
                <option value="">Whole experiment</option>
                {samples.map((s) => (
                  <option key={s.id} value={s.id}>
                    Sample: {s.label}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="exp-needed">Rule</Label>
              <Select
                id="exp-needed"
                value={needed}
                onChange={(e) => setNeeded(e.target.value as "true" | "false")}
              >
                <option value="true">Expected</option>
                <option value="false">Not needed</option>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="exp-contact">Contact override</Label>
              <Select
                id="exp-contact"
                value={contactId}
                onChange={(e) => setContactId(e.target.value)}
              >
                <option value="">Default / owner fallback</option>
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </div>

            <div className="flex items-end">
              <Button type="submit" disabled={busy || !measurementId} className="w-full">
                {busy ? "Saving..." : "Save rule"}
              </Button>
            </div>
          </form>

          {error ? (
            <p
              className="rounded-md border border-[var(--status-missing-border)] bg-[var(--status-missing-bg)] px-3 py-2 text-sm text-[var(--status-missing-fg)]"
              role="alert"
            >
              {error}
            </p>
          ) : null}
          {message ? (
            <p className="text-sm text-[var(--status-done-fg)]">{message}</p>
          ) : null}

          {expectations.length === 0 ? (
            <EmptyState
              title="No expectations configured yet"
              description="All empty cells show as Blank until you mark a measurement as expected."
            />
          ) : (
            <div className="flex flex-wrap gap-2 pt-1">
              {expectations.map((ex) => {
                const meas = measMap.get(ex.measurement_id);
                const sample = ex.sample_id ? sampleMap.get(ex.sample_id) : null;
                const contact = ex.contact_id ? profileMap.get(ex.contact_id) : null;
                return (
                  <div
                    key={ex.id}
                    className="flex max-w-full flex-wrap items-center gap-2 rounded-md border border-border bg-elevated/40 px-2.5 py-1.5 text-xs"
                  >
                    <span className="font-medium text-foreground">
                      {meas?.name ?? "Measurement"}
                    </span>
                    <Badge variant="outline" className="font-scientific">
                      {sample ? `Sample ${sample.label}` : "All samples"}
                    </Badge>
                    <Badge variant={ex.needed ? "info" : "neutral"}>
                      {ex.needed ? "Expected" : "Not needed"}
                    </Badge>
                    {contact ? (
                      <span className="text-muted-foreground">({contact.name})</span>
                    ) : null}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onRemove(ex.id)}
                      className="ml-1 rounded px-1 text-muted-foreground hover:text-destructive focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                      aria-label="Remove expectation"
                    >
                      &times;
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      ) : null}
    </Card>
  );
}
