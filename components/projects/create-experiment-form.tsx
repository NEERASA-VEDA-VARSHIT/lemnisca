"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Profile } from "@/lib/db/types";
import { createExperiment } from "@/server/actions/experiments";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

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
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>New experiment</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="exp-name">Experiment name</Label>
            <Input
              id="exp-name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Fed-batch glucose feed screen"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="exp-code">Code (optional, auto if blank)</Label>
            <Input
              id="exp-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Auto (E002...)"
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
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="exp-summary">Summary (human notes)</Label>
            <Textarea
              id="exp-summary"
              rows={2}
              value={humanSummary}
              onChange={(e) => setHumanSummary(e.target.value)}
              placeholder="Goal, media, or conditions"
            />
          </div>
          {error ? (
            <p className="text-sm text-destructive sm:col-span-3" role="alert">
              {error}
            </p>
          ) : null}
          <div className="sm:col-span-3">
            <Button type="submit" disabled={saving}>
              {saving ? "Creating..." : "Create experiment"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
