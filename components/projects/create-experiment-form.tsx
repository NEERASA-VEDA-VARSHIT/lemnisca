"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import type { Profile } from "@/lib/db/types";
import { createExperiment } from "@/server/actions/experiments";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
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

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        titleId="create-experiment-title"
        title="Create experiment"
        description="Add a new run to track samples, measurements, and source files."
        busy={saving}
      >
        <form onSubmit={onSubmit} className="space-y-4">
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
            <p
              className="rounded-md border border-[var(--status-missing-border)] bg-[var(--status-missing-bg)] px-3 py-2 text-sm text-[var(--status-missing-fg)]"
              role="alert"
            >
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
      </Dialog>
    </>
  );
}
