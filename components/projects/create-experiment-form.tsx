"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, X } from "lucide-react";
import type { Profile } from "@/lib/db/types";
import { createExperiment } from "@/server/actions/experiments";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

export function CreateExperimentForm({
  projectId,
  profiles,
  currentUserId,
}: {
  projectId: string;
  profiles: Profile[];
  currentUserId: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [ownerId, setOwnerId] = useState(currentUserId);
  const [humanSummary, setHumanSummary] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !saving) setOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, saving]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const res = await createExperiment({
        projectId,
        name,
        code: code.trim() || undefined,
        ownerId,
        humanSummary,
      });
      if (!res.ok) {
        setError(res.error ?? "Failed to create experiment");
        return;
      }
      setName("");
      setCode("");
      setHumanSummary("");
      setOpen(false);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
      >
        <Plus className="h-4 w-4" />
        <span>New experiment</span>
      </Button>

      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-experiment-title"
        >
          <div
            className="fixed inset-0 bg-black/55 backdrop-blur-2xs"
            onClick={() => {
              if (!saving) setOpen(false);
            }}
          />
          <div className="relative z-10 w-full max-w-lg rounded-lg border bg-card p-6 text-card-foreground shadow-xl">
            <div className="flex items-start justify-between gap-4 border-b pb-3">
              <div>
                <h2 id="create-experiment-title" className="text-lg font-semibold">
                  Create experiment
                </h2>
                <p className="text-xs text-muted-foreground">
                  Add a new run to track samples, measurements, and source files.
                </p>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => setOpen(false)}
                aria-label="Close dialog"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={onSubmit} className="mt-4 space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="exp-name">Experiment name</Label>
                <Input
                  id="exp-name"
                  required
                  autoFocus
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Fed-batch glucose feed screen"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="exp-code">Code (optional)</Label>
                  <Input
                    id="exp-code"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="Auto-assigned if blank"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="exp-owner">Owner</Label>
                  <Select
                    id="exp-owner"
                    value={ownerId}
                    onChange={(e) => setOwnerId(e.target.value)}
                  >
                    {profiles.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="exp-summary">Protocol notes (optional)</Label>
                <Textarea
                  id="exp-summary"
                  rows={3}
                  value={humanSummary}
                  onChange={(e) => setHumanSummary(e.target.value)}
                  placeholder="Goal, media, or conditions"
                />
              </div>

              {error ? (
                <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
                  {error}
                </p>
              ) : null}

              <div className="flex items-center justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={saving}
                  onClick={() => setOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={saving}>
                  {saving ? "Creating..." : "Create experiment"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </>
  );
}
