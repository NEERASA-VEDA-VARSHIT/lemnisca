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
  const [samplesOpen, setSamplesOpen] = useState(true);
  const [showSampleForm, setShowSampleForm] = useState(samples.length === 0);
  const [measurementsOpen, setMeasurementsOpen] = useState(false);

  const profileMap = new Map(profiles.map((p) => [p.id, p.name]));

  return (
    <div id="experiment-setup" className="space-y-4">
      {/* 1. Samples (open by default) */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <CardTitle>Samples ({samples.length})</CardTitle>
            <CardDescription>
              Registered samples for this run. Sample labels remain exact strings; unknown sample times stay pending rather than missing.
            </CardDescription>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-expanded={samplesOpen}
            onClick={() => setSamplesOpen((v) => !v)}
          >
            {samplesOpen ? (
              <>
                <ChevronUp className="h-4 w-4" />
                <span>Hide samples</span>
              </>
            ) : (
              <>
                <ChevronDown className="h-4 w-4" />
                <span>Show samples</span>
              </>
            )}
          </Button>
        </CardHeader>

        {samplesOpen ? (
          <CardContent className="space-y-4">
            <div className="flex justify-end">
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
            </div>

            {samples.length === 0 ? (
              <EmptyState
                title="No samples registered yet"
                description="Use the sample editor below to add single samples or batch-paste rows."
              />
            ) : (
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
            )}

            {showSampleForm ? <AddSamplesPanel experimentId={experimentId} /> : null}
          </CardContent>
        ) : null}
      </Card>

      {/* 2. Expected measurements and contacts (collapsed by default) */}
      <ExpectationDialog
        experimentId={experimentId}
        samples={samples}
        measurements={measurements}
        expectations={expectations}
        profiles={profiles}
        defaultOpen={false}
      />

      {/* 3. Measurement reference (collapsed by default) */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <CardTitle>Measurement reference ({measurements.length})</CardTitle>
            <CardDescription>
              Contact fallback order: cell override &rarr; experiment rule &rarr; measurement default &rarr; experiment owner (
              <span className="font-medium text-foreground">{ownerName}</span>).
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {userRole === "admin" ? (
              <Button asChild size="sm" variant="outline">
                <Link href="/admin">
                  <ShieldCheck className="h-4 w-4" />
                  <span>Manage in Admin</span>
                </Link>
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-expanded={measurementsOpen}
              onClick={() => setMeasurementsOpen((v) => !v)}
            >
              {measurementsOpen ? (
                <>
                  <ChevronUp className="h-4 w-4" />
                  <span>Hide reference</span>
                </>
              ) : (
                <>
                  <ChevronDown className="h-4 w-4" />
                  <span>Show reference</span>
                </>
              )}
            </Button>
          </div>
        </CardHeader>

        {measurementsOpen ? (
          <CardContent>
            {measurements.length === 0 ? (
              <EmptyState
                title="No measurements defined"
                description="Admins can configure lab measurements, units, aliases, and SLA due hours under Admin."
              />
            ) : (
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
            )}
          </CardContent>
        ) : null}
      </Card>
    </div>
  );
}
