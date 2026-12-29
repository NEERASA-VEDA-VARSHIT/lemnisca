"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { upsertSamples } from "@/server/actions/experiments";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export function AddSamplesPanel({ experimentId }: { experimentId: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<"single" | "batch">("single");
  const [label, setLabel] = useState("");
  const [vessel, setVessel] = useState("");
  const [sampledAtIst, setSampledAtIst] = useState("");
  const [extraNote, setExtraNote] = useState("");
  const [batchText, setBatchText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submitSingle(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setSaving(true);
    try {
      const res = await upsertSamples({
        experimentId,
        samples: [
          {
            label,
            vessel: vessel || null,
            sampledAtIst: sampledAtIst || null,
            extra: extraNote.trim() ? { note: extraNote.trim() } : {},
          },
        ],
      });
      if (!res.ok) {
        setError(res.error ?? "Failed to save sample");
        return;
      }
      setLabel("");
      setVessel("");
      setSampledAtIst("");
      setExtraNote("");
      setMessage("Sample saved.");
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function submitBatch(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);

    const lines = batchText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length === 0) {
      setError("Paste at least one sample line.");
      return;
    }

    const samples = lines.map((line) => {
      const sep = line.includes("\t") ? "\t" : ",";
      const [lbl = "", vsl = "", timeIst = "", note = ""] = line
        .split(sep)
        .map((c) => c.trim());
      return {
        label: lbl,
        vessel: vsl || null,
        sampledAtIst: timeIst || null,
        extra: note ? { note } : {},
      };
    });

    setSaving(true);
    try {
      const res = await upsertSamples({ experimentId, samples });
      if (!res.ok) {
        setError(res.error ?? "Failed to save samples");
        return;
      }
      setBatchText("");
      setMessage(`Saved ${res.count ?? samples.length} sample(s).`);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-3">
        <div>
          <CardTitle>Add or update samples</CardTitle>
          <CardDescription>
            Exact string labels such as <span className="font-scientific">4.1</span> and{" "}
            <span className="font-scientific">4.10</span> are preserved verbatim.
          </CardDescription>
        </div>
        <div className="flex gap-2">
          <Button
            type="button"
            size="sm"
            variant={mode === "single" ? "default" : "outline"}
            onClick={() => setMode("single")}
          >
            Single
          </Button>
          <Button
            type="button"
            size="sm"
            variant={mode === "batch" ? "default" : "outline"}
            onClick={() => setMode("batch")}
          >
            Batch paste
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {mode === "single" ? (
          <form onSubmit={submitSingle} className="grid gap-4 sm:grid-cols-4">
            <div className="space-y-1.5">
              <Label htmlFor="samp-label">Label (exact text)</Label>
              <Input
                id="samp-label"
                required
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="e.g. 4.1 or 4.10"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="samp-vessel">Vessel</Label>
              <Input
                id="samp-vessel"
                value={vessel}
                onChange={(e) => setVessel(e.target.value)}
                placeholder="e.g. Flask-A"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="samp-time">Sampled at (IST)</Label>
              <Input
                id="samp-time"
                type="datetime-local"
                value={sampledAtIst}
                onChange={(e) => setSampledAtIst(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="samp-note">Note (extra)</Label>
              <Input
                id="samp-note"
                value={extraNote}
                onChange={(e) => setExtraNote(e.target.value)}
                placeholder="Optional note"
              />
            </div>
            <div className="sm:col-span-4">
              <Button type="submit" disabled={saving}>
                {saving ? "Saving..." : "Save sample"}
              </Button>
            </div>
          </form>
        ) : (
          <form onSubmit={submitBatch} className="space-y-3">
            <p className="text-xs text-muted-foreground">
              One line per sample: <code>label, vessel, YYYY-MM-DDTHH:mm (IST), note</code> (tab or comma separated; leave time blank if unknown).
            </p>
            <Textarea
              rows={4}
              value={batchText}
              onChange={(e) => setBatchText(e.target.value)}
              placeholder={"4.1, Flask-A, 2026-12-01T10:00, baseline\n4.10, Flask-A, 2026-12-01T16:00"}
            />
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Save batch"}
            </Button>
          </form>
        )}

        {error ? (
          <p
            className="mt-3 rounded-md border border-[var(--status-missing-border)] bg-[var(--status-missing-bg)] px-3 py-2 text-sm text-[var(--status-missing-fg)]"
            role="alert"
          >
            {error}
          </p>
        ) : null}
        {message ? (
          <p className="mt-3 text-sm text-[var(--status-done-fg)]">{message}</p>
        ) : null}
      </CardContent>
    </Card>
  );
}
