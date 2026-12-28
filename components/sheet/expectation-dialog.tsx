"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { ExpectationRow, Measurement, Profile, Sample } from "@/lib/db/types";
import { deleteExpectation, setExpectation } from "@/server/actions/expectations";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export function ExpectationDialog({
  experimentId,
  samples,
  measurements,
  expectations,
  profiles,
}: {
  experimentId: string;
  samples: Sample[];
  measurements: Measurement[];
  expectations: ExpectationRow[];
  profiles: Profile[];
}) {
  const router = useRouter();
  const [measurementId, setMeasurementId] = useState(measurements[0]?.id ?? "");
  const [sampleId, setSampleId] = useState<string>(""); // "" = experiment-wide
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
      <CardHeader>
        <CardTitle>Expectations &amp; contacts</CardTitle>
        <CardDescription>
          Mark measurements as expected for the whole experiment or override individual samples. Unconfigured measurements stay blank (never overdue).
        </CardDescription>
      </CardHeader>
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
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}
        {message ? <p className="text-sm text-emerald-700">{message}</p> : null}

        {expectations.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No expectations configured yet — all empty cells show as Blank.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2 pt-1">
            {expectations.map((ex) => {
              const meas = measMap.get(ex.measurement_id);
              const sample = ex.sample_id ? sampleMap.get(ex.sample_id) : null;
              const contact = ex.contact_id ? profileMap.get(ex.contact_id) : null;
              return (
                <div
                  key={ex.id}
                  className="flex items-center gap-2 rounded-md border px-2.5 py-1 text-xs"
                >
                  <span className="font-medium">{meas?.name ?? "Measurement"}</span>
                  <Badge variant="outline">
                    {sample ? `Sample ${sample.label}` : "All samples"}
                  </Badge>
                  <Badge variant={ex.needed ? "secondary" : "outline"}>
                    {ex.needed ? "Expected" : "Not needed"}
                  </Badge>
                  {contact ? (
                    <span className="text-muted-foreground">({contact.name})</span>
                  ) : null}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onRemove(ex.id)}
                    className="ml-1 text-muted-foreground hover:text-destructive"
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
    </Card>
  );
}
