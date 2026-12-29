"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronUp, ShieldCheck } from "lucide-react";
import type {
  ExpectationRow,
  Measurement,
  Profile,
  Sample,
  UserRole,
} from "@/lib/db/types";
import { formatIst } from "@/lib/domain/time";
import { AddSamplesPanel } from "@/components/experiments/samples-panel";
import { ExpectationDialog } from "@/components/sheet/expectation-dialog";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export function ExperimentSetup({
  experimentId,
  ownerName,
  samples,
  measurements,
  expectations,
  profiles,
  userRole,
}: {
  experimentId: string;
  ownerName: string;
  samples: Sample[];
  measurements: Measurement[];
  expectations: ExpectationRow[];
  profiles: Profile[];
  userRole: UserRole;
}) {
  const [showSampleForm, setShowSampleForm] = useState(samples.length === 0);
  const profileMap = new Map(profiles.map((p) => [p.id, p.name]));

  return (
    <div id="experiment-setup" className="space-y-6">
      {/* 1. Sample roster + progressive disclosure add/update form */}
      <Card>
        <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-3">
          <div>
            <CardTitle>Samples ({samples.length})</CardTitle>
            <CardDescription>
              Registered samples for this run. Sample labels remain exact strings; unknown sample times stay pending rather than missing.
            </CardDescription>
          </div>
          <Button
            type="button"
            variant={showSampleForm ? "outline" : "default"}
            size="sm"
            onClick={() => setShowSampleForm((v) => !v)}
          >
            {showSampleForm ? (
              <>
                <ChevronUp className="h-4 w-4" />
                <span>Hide sample editor</span>
              </>
            ) : (
              <>
                <ChevronDown className="h-4 w-4" />
                <span>Add or update samples</span>
              </>
            )}
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          {samples.length === 0 ? (
            <EmptyState
              title="No samples registered yet"
              description="Use the sample editor below to add single samples or batch-paste rows."
            />
          ) : (
            <div className="rounded-md border border-border">
              <Table>
                <TableHeader>
                  <TableRow className="bg-elevated/40 hover:bg-elevated/40">
                    <TableHead>Sample label</TableHead>
                    <TableHead>Vessel</TableHead>
                    <TableHead>Sampled at (IST)</TableHead>
                    <TableHead>Notes / Extra</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {samples.map((s) => {
                    const note =
                      typeof s.extra?.note === "string" ? s.extra.note : null;
                    return (
                      <TableRow key={s.id}>
                        <TableCell className="font-scientific font-semibold text-foreground">
                          {s.label}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {s.vessel ?? "—"}
                        </TableCell>
                        <TableCell className="font-scientific text-xs text-muted-foreground">
                          {s.sampled_at ? formatIst(s.sampled_at) : "Unknown"}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {note ?? "—"}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {showSampleForm ? <AddSamplesPanel experimentId={experimentId} /> : null}

      {/* 2. Expectations & contact overrides */}
      <ExpectationDialog
        experimentId={experimentId}
        samples={samples}
        measurements={measurements}
        expectations={expectations}
        profiles={profiles}
      />

      {/* 3. Measurement definitions & contact fallback order */}
      <Card>
        <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-3">
          <div>
            <CardTitle>Measurement definitions &amp; contacts ({measurements.length})</CardTitle>
            <CardDescription>
              Contact priority order: cell override &rarr; experiment rule &rarr; measurement default &rarr; experiment owner (
              <span className="font-medium text-foreground">{ownerName}</span>).
            </CardDescription>
          </div>
          {userRole === "admin" ? (
            <Button asChild size="sm" variant="outline">
              <Link href="/admin">
                <ShieldCheck className="h-4 w-4" />
                <span>Manage in Admin</span>
              </Link>
            </Button>
          ) : null}
        </CardHeader>
        <CardContent>
          {measurements.length === 0 ? (
            <EmptyState
              title="No measurements defined"
              description="Admins can configure lab measurements, units, aliases, and SLA due hours under Admin."
            />
          ) : (
            <div className="rounded-md border border-border">
              <Table>
                <TableHeader>
                  <TableRow className="bg-elevated/40 hover:bg-elevated/40">
                    <TableHead>Measurement</TableHead>
                    <TableHead>Unit</TableHead>
                    <TableHead>Due hours</TableHead>
                    <TableHead>Aliases</TableHead>
                    <TableHead>Default contact</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {measurements.map((m) => (
                    <TableRow key={m.id}>
                      <TableCell className="font-medium text-foreground">
                        {m.name}
                      </TableCell>
                      <TableCell className="font-scientific text-xs text-muted-foreground">
                        {m.unit ?? "unitless"}
                      </TableCell>
                      <TableCell className="font-scientific text-xs text-muted-foreground">
                        {m.due_hours}h
                      </TableCell>
                      <TableCell>
                        {m.aliases.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {m.aliases.map((alias) => (
                              <Badge
                                key={alias}
                                variant="neutral"
                                className="font-scientific text-[11px]"
                              >
                                {alias}
                              </Badge>
                            ))}
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {m.contact_id
                          ? profileMap.get(m.contact_id) ?? "Assigned member"
                          : `Owner (${ownerName})`}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
