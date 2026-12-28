"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Measurement, Profile } from "@/lib/db/types";
import {
  createMeasurement,
  updateMeasurement,
  updateMemberRole,
} from "@/server/actions/admin";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
}: {
  measurements: Measurement[];
  profiles: Profile[];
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

  async function onQuickDueUpdate(m: Measurement, newDue: number) {
    setError(null);
    const res = await updateMeasurement({
      id: m.id,
      unit: m.unit ?? "",
      aliasesText: m.aliases.join(", "),
      contactId: m.contact_id ?? "",
      dueHours: newDue,
    });
    if (!res.ok) {
      setError(res.error ?? "Failed to update measurement");
      return;
    }
    router.refresh();
  }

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
              </TableRow>
            </TableHeader>
            <TableBody>
              {measurements.map((m) => {
                const contact = profiles.find((p) => p.id === m.contact_id);
                return (
                  <TableRow key={m.id}>
                    <TableCell className="font-medium">{m.name}</TableCell>
                    <TableCell>{m.unit ?? "—"}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {m.aliases.length > 0 ? m.aliases.join(", ") : "—"}
                    </TableCell>
                    <TableCell>{contact?.name ?? "—"}</TableCell>
                    <TableCell className="flex items-center gap-2">
                      <span>{m.due_hours}h</span>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => onQuickDueUpdate(m, m.due_hours === 24 ? 48 : 24)}
                      >
                        Toggle 24/48h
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
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      {message ? <p className="text-sm text-emerald-700">{message}</p> : null}
    </div>
  );
}
