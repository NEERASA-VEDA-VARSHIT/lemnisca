import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentProfile, getExperimentDetail } from "@/lib/db/queries";
import { formatIst } from "@/lib/domain/time";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { AddSamplesPanel } from "@/components/experiments/samples-panel";
import { MakePrimaryButton } from "@/components/experiments/make-primary-button";

export default async function ExperimentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getCurrentProfile();
  if (!session) redirect("/login");

  const { id } = await params;
  const { experiment, project, samples, measurements, results, profiles } =
    await getExperimentDetail(id);

  if (!experiment) notFound();

  const owner = profiles.find((p) => p.id === experiment.owner_id);
  const sampleMap = new Map(samples.map((s) => [s.id, s]));
  const measurementMap = new Map(measurements.map((m) => [m.id, m]));

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-6">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b pb-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Link href="/projects" className="underline underline-offset-4">
              Projects
            </Link>
            <span>/</span>
            {project ? (
              <Link
                href={`/projects/${project.id}`}
                className="underline underline-offset-4"
              >
                {project.name}
              </Link>
            ) : null}
          </div>
          <div className="mt-1 flex items-center gap-2">
            <Badge variant="outline">{experiment.code}</Badge>
            <h1 className="text-2xl font-semibold tracking-tight">
              {experiment.name}
            </h1>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Owner: {owner?.name ?? "Unassigned"} · Created {formatIst(experiment.created_at)}
          </p>
        </div>
        <Button asChild>
          <Link href={`/experiments/${experiment.id}/upload`}>
            Manual / Paste Entry
          </Link>
        </Button>
      </header>

      <AddSamplesPanel experimentId={experiment.id} />

      <Card>
        <CardHeader>
          <CardTitle>Samples ({samples.length})</CardTitle>
          <CardDescription>
            Time-ordered in IST (samples without a sampled time appear last). Labels are exact text.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {samples.length === 0 ? (
            <p className="text-sm text-muted-foreground">No samples added yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Label</TableHead>
                  <TableHead>Vessel</TableHead>
                  <TableHead>Sampled at (IST)</TableHead>
                  <TableHead>Extra</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {samples.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell className="font-mono font-medium">{s.label}</TableCell>
                    <TableCell>{s.vessel ?? "—"}</TableCell>
                    <TableCell>{formatIst(s.sampled_at)}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {Object.keys(s.extra ?? {}).length > 0
                        ? JSON.stringify(s.extra)
                        : "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Confirmed results ({results.length})</CardTitle>
          <CardDescription>
            Full sheet matrix, gap statuses, and contacts arrive in Phase 3.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {results.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No results yet. Use Manual / Paste Entry to add values.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Sample</TableHead>
                  <TableHead>Measurement</TableHead>
                  <TableHead>Raw</TableHead>
                  <TableHead>Dilution</TableHead>
                  <TableHead>Value</TableHead>
                  <TableHead>Primary</TableHead>
                  <TableHead>Entered (IST)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {results.map((r) => {
                  const s = sampleMap.get(r.sample_id);
                  const m = measurementMap.get(r.measurement_id);
                  return (
                    <TableRow key={r.id}>
                      <TableCell className="font-mono">{s?.label ?? r.sample_id}</TableCell>
                      <TableCell>{m?.name ?? r.measurement_id}</TableCell>
                      <TableCell>{r.raw_value ?? "—"}</TableCell>
                      <TableCell>{r.dilution}x</TableCell>
                      <TableCell className="font-medium">
                        {r.value !== null
                          ? `${r.value} ${r.unit ?? ""}`
                          : r.value_text ?? "—"}
                      </TableCell>
                      <TableCell>
                        {r.is_primary ? (
                          <Badge>Primary</Badge>
                        ) : (
                          <MakePrimaryButton
                            experimentId={experiment.id}
                            resultId={r.id}
                          />
                        )}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {formatIst(r.created_at)}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
