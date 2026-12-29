"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Pencil } from "lucide-react";
import type { Measurement, Profile } from "@/lib/db/types";
import {
  createMeasurement,
  updateMeasurement,
  updateMemberRole,
} from "@/server/actions/admin";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export function AdminPanel({
  measurements,
  profiles,
  resultCountByMeasurement = {},
}: {
  measurements: Measurement[];
  profiles: Profile[];
  resultCountByMeasurement?: Record<string, number>;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [unit, setUnit] = useState("");
  const [aliasesText, setAliasesText] = useState("");
  const [contactId, setContactId] = useState("");
  const [dueHours, setDueHours] = useState("24");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [editingMeas, setEditingMeas] = useState<Measurement | null>(null);
  const [editUnit, setEditUnit] = useState("");
  const [editAliasesText, setEditAliasesText] = useState("");
  const [editContactId, setEditContactId] = useState("");
  const [editDueHours, setEditDueHours] = useState("24");
  const [editError, setEditError] = useState<string | null>(null);
  const [editSaving, setEditSaving] = useState(false);

  function openEditDialog(m: Measurement) {
    setEditingMeas(m);
    setEditUnit(m.unit ?? "");
    setEditAliasesText(m.aliases.join(", "));
    setEditContactId(m.contact_id ?? "");
    setEditDueHours(String(m.due_hours));
    setEditError(null);
  }

  async function onCreateMeasurement(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const res = await createMeasurement({
        name,
        unit,
        aliasesText,
        contactId,
        dueHours: Number(dueHours) || 24,
      });
      if (!res.ok) {
        setError(res.error ?? "Failed to create measurement");
        return;
      }
      setName("");
      setUnit("");
      setAliasesText("");
      setContactId("");
      setDueHours("24");
      setMessage("Measurement added.");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function onSaveEditMeasurement(e: React.FormEvent) {
    e.preventDefault();
    if (!editingMeas) return;
    setEditError(null);
    setError(null);
    setMessage(null);
    setEditSaving(true);
    try {
      const res = await updateMeasurement({
        id: editingMeas.id,
        unit: editUnit,
        aliasesText: editAliasesText,
        contactId: editContactId,
        dueHours: Number(editDueHours) || 24,
      });
      if (!res.ok) {
        setEditError(res.error ?? "Failed to update measurement");
        return;
      }
      const updatedName = editingMeas.name;
      setEditingMeas(null);
      setMessage(`Updated measurement ${updatedName}.`);
      router.refresh();
    } finally {
      setEditSaving(false);
    }
  }

  async function onChangeRole(profileId: string, role: "admin" | "member") {
    setError(null);
    setMessage(null);
    const res = await updateMemberRole({ profileId, role });
    if (!res.ok) {
      setError(res.error ?? "Failed to update role");
      return;
    }
    setMessage("Member role updated.");
    router.refresh();
  }

  const editingResultCount = editingMeas
    ? resultCountByMeasurement[editingMeas.id] ?? 0
    : 0;
  const editingUnitLocked = editingResultCount > 0;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Add measurement</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={onCreateMeasurement} className="grid gap-4 sm:grid-cols-5">
            <div className="space-y-1.5">
              <Label htmlFor="m-name">Name</Label>
              <Input
                id="m-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Acetate"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="m-unit">Unit</Label>
              <Input
                id="m-unit"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="e.g. g/L"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="m-aliases">Aliases (comma-separated)</Label>
              <Input
                id="m-aliases"
                value={aliasesText}
                onChange={(e) => setAliasesText(e.target.value)}
                placeholder="Acetic acid, Ac"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="m-contact">Default contact</Label>
              <Select
                id="m-contact"
                value={contactId}
                onChange={(e) => setContactId(e.target.value)}
              >
                <option value="">None</option>
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="m-due">Due (hours)</Label>
              <Input
                id="m-due"
                type="number"
                min={1}
                max={720}
                value={dueHours}
                onChange={(e) => setDueHours(e.target.value)}
              />
            </div>
            <div className="sm:col-span-5">
              <Button type="submit" disabled={busy}>
                {busy ? "Adding..." : "Add measurement"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Measurements ({measurements.length})</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Unit</TableHead>
                <TableHead>Aliases</TableHead>
                <TableHead>Default contact</TableHead>
                <TableHead>Due hours</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {measurements.map((m) => {
                const contact = profiles.find((p) => p.id === m.contact_id);
                const resultCount = resultCountByMeasurement[m.id] ?? 0;
                return (
                  <TableRow key={m.id}>
                    <TableCell className="font-medium text-foreground">
                      {m.name}
                    </TableCell>
                    <TableCell className="font-scientific text-xs">
                      {m.unit ?? "—"}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {m.aliases.length > 0 ? m.aliases.join(", ") : "—"}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {contact?.name ?? "—"}
                    </TableCell>
                    <TableCell className="font-scientific text-xs">
                      {m.due_hours}h
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        aria-label={`Edit measurement ${m.name}`}
                        onClick={() => openEditDialog(m)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>Edit</span>
                        {resultCount > 0 ? (
                          <span className="sr-only">
                            ({resultCount} recorded results)
                          </span>
                        ) : null}
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Members ({profiles.length})</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Change role</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {profiles.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="font-medium">{p.name}</TableCell>
                  <TableCell>
                    <Badge variant={p.role === "admin" ? "default" : "secondary"}>
                      {p.role}
                    </Badge>
                  </TableCell>
                  <TableCell className="w-44">
                    <Select
                      aria-label={`Role for ${p.name}`}
                      value={p.role}
                      onChange={(e) =>
                        onChangeRole(p.id, e.target.value as "admin" | "member")
                      }
                    >
                      <option value="member">member</option>
                      <option value="admin">admin</option>
                    </Select>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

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

      <Dialog
        open={Boolean(editingMeas)}
        onClose={() => {
          if (!editSaving) setEditingMeas(null);
        }}
        titleId="edit-measurement-title"
        title={editingMeas ? `Edit measurement: ${editingMeas.name}` : "Edit measurement"}
        description="Update unit, aliases, default contact, or expected due hours."
        busy={editSaving}
      >
        <form onSubmit={onSaveEditMeasurement} className="space-y-4">
          <div className="rounded-md border border-[var(--status-pending-border)] bg-[var(--status-pending-bg)] px-3 py-2.5 text-xs text-[var(--status-pending-fg)]">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <div className="space-y-1">
                <p className="font-medium">
                  Changing a unit does not convert existing measurement values.
                </p>
                {editingUnitLocked ? (
                  <p className="font-scientific">
                    Unit is locked because {editingResultCount} recorded result
                    {editingResultCount === 1 ? "" : "s"} already use this measurement.
                  </p>
                ) : null}
              </div>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="edit-m-unit">Unit</Label>
              <Input
                id="edit-m-unit"
                value={editUnit}
                disabled={editingUnitLocked || editSaving}
                onChange={(e) => setEditUnit(e.target.value)}
                placeholder="e.g. g/L"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="edit-m-due">Due (hours)</Label>
              <Input
                id="edit-m-due"
                type="number"
                required
                min={1}
                max={720}
                disabled={editSaving}
                value={editDueHours}
                onChange={(e) => setEditDueHours(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="edit-m-aliases">Aliases (comma-separated)</Label>
            <Input
              id="edit-m-aliases"
              disabled={editSaving}
              value={editAliasesText}
              onChange={(e) => setEditAliasesText(e.target.value)}
              placeholder="Acetic acid, Ac"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="edit-m-contact">Default contact</Label>
            <Select
              id="edit-m-contact"
              disabled={editSaving}
              value={editContactId}
              onChange={(e) => setEditContactId(e.target.value)}
            >
              <option value="">None</option>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </div>

          {editError ? (
            <p
              className="rounded-md border border-[var(--status-missing-border)] bg-[var(--status-missing-bg)] px-3 py-2 text-sm text-[var(--status-missing-fg)]"
              role="alert"
            >
              {editError}
            </p>
          ) : null}

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={editSaving}
              onClick={() => setEditingMeas(null)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={editSaving}>
              {editSaving ? "Saving..." : "Save changes"}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
