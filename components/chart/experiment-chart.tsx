"use client";

import { useMemo, useState } from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { Measurement, ResultRow, Sample } from "@/lib/db/types";
import { buildTimeSeriesChart, type ChartPoint } from "@/lib/domain/chart";
import { formatIst } from "@/lib/domain/time";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";

const CHART_SERIES_VARS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "var(--chart-6)",
];

function formatShortIstTick(ms: number): string {
  const iso = new Date(ms).toISOString();
  const formatted = formatIst(iso);
  return formatted.replace(" IST", "");
}

function ThemeChartTooltip({
  active,
  payload,
  label,
  unit,
  points,
}: {
  active?: boolean;
  payload?: Array<{
    name?: string | number;
    value?: string | number;
    color?: string;
    dataKey?: string | number;
  }>;
  label?: string | number;
  unit: string | null;
  points: ChartPoint[];
}) {
  if (!active || !payload || payload.length === 0 || label === undefined) {
    return null;
  }

  const ts = Number(label);
  const pt = points.find((p) => p.timestampMs === ts);
  const sampleLabels = pt?.sampleLabels?.length ? pt.sampleLabels.join(", ") : null;

  return (
    <div className="rounded-md border border-border bg-card px-3 py-2 text-xs text-card-foreground shadow-[var(--shadow-elevated)]">
      <div className="font-scientific font-semibold text-foreground">
        {Number.isNaN(ts) ? String(label) : formatIst(new Date(ts).toISOString())}
      </div>
      {sampleLabels ? (
        <div className="font-scientific mt-0.5 text-[11px] text-muted-foreground">
          Sample: {sampleLabels}
        </div>
      ) : null}
      <div className="mt-1.5 space-y-1">
        {payload.map((entry, idx) => (
          <div
            key={`${entry.dataKey ?? idx}`}
            className="flex items-center justify-between gap-4"
          >
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <span
                className="inline-block h-2 w-2 rounded-full"
                style={{ backgroundColor: entry.color || "var(--chart-1)" }}
              />
              <span>{String(entry.name ?? entry.dataKey ?? "")}</span>
            </span>
            <span className="font-scientific font-medium text-foreground">
              {entry.value}
              {unit ? ` ${unit}` : ""}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ExperimentChart({
  samples,
  measurements,
  results,
}: {
  samples: Sample[];
  measurements: Measurement[];
  results: ResultRow[];
}) {
  const defaultMeasId = useMemo(() => {
    const withNumeric = measurements.find((m) =>
      results.some((r) => r.is_primary && r.measurement_id === m.id && r.value !== null)
    );
    return withNumeric?.id ?? measurements[0]?.id ?? "";
  }, [measurements, results]);

  const [measurementId, setMeasurementId] = useState(defaultMeasId);
  const [compareId, setCompareId] = useState("");
  const [includeFlagged, setIncludeFlagged] = useState(false);

  const chart = useMemo(
    () =>
      buildTimeSeriesChart({
        samples,
        measurements,
        results,
        measurementId,
        compareMeasurementId: compareId || null,
        includeFlagged,
      }),
    [samples, measurements, results, measurementId, compareId, includeFlagged]
  );

  const hasNumericPoint = chart.points.some((pt) =>
    chart.series.some((s) => typeof pt[s.key] === "number")
  );

  const hasExclusions =
    chart.excluded.noTimestampCount > 0 ||
    chart.excluded.textOnlyCount > 0 ||
    chart.excluded.flaggedExcludedCount > 0;

  return (
    <Card id="experiment-chart">
      <CardHeader className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle>Time-series visualization</CardTitle>
              {chart.unit ? (
                <Badge variant="outline" className="font-scientific">
                  {chart.unit}
                </Badge>
              ) : (
                <Badge variant="neutral">Unitless</Badge>
              )}
            </div>
            <CardDescription>
              Confirmed primary numeric observations against sample timestamps (IST). Missing time points remain gaps; incompatible units are never mixed.
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <Label htmlFor="chart-meas">Measurement</Label>
              <Select
                id="chart-meas"
                value={measurementId}
                onChange={(e) => {
                  setMeasurementId(e.target.value);
                  setCompareId("");
                }}
              >
                {measurements.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} {m.unit ? `(${m.unit})` : ""}
                  </option>
                ))}
              </Select>
            </div>

            {chart.compatibleMeasurements.length > 0 ? (
              <div className="space-y-1">
                <Label htmlFor="chart-compare">Compare ({chart.unit})</Label>
                <Select
                  id="chart-compare"
                  value={compareId}
                  onChange={(e) => setCompareId(e.target.value)}
                >
                  <option value="">None</option>
                  {chart.compatibleMeasurements.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.unit})
                    </option>
                  ))}
                </Select>
              </div>
            ) : null}

            <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-elevated">
              <input
                type="checkbox"
                className="accent-[var(--primary)]"
                checked={includeFlagged}
                onChange={(e) => setIncludeFlagged(e.target.checked)}
              />
              <span>Include flagged</span>
            </label>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        {measurements.length === 0 ? (
          <EmptyState
            title="No measurements configured"
            description="Configure measurements in Admin before plotting time-series series."
          />
        ) : !hasNumericPoint ? (
          <EmptyState
            title="No plottable timed numeric observations"
            description={`No primary numeric readings with valid timestamps exist yet for ${chart.measurement?.name ?? "this measurement"}.`}
          />
        ) : (
          <div className="h-76 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={chart.points}
                margin={{ top: 12, right: 20, bottom: 12, left: 10 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="var(--chart-grid)"
                />
                <XAxis
                  dataKey="timestampMs"
                  type="number"
                  scale="time"
                  domain={["dataMin", "dataMax"]}
                  tickFormatter={formatShortIstTick}
                  stroke="var(--chart-axis)"
                  tick={{ fill: "var(--chart-axis)", fontSize: 11 }}
                />
                <YAxis
                  stroke="var(--chart-axis)"
                  tick={{ fill: "var(--chart-axis)", fontSize: 11 }}
                  label={
                    chart.unit
                      ? {
                          value: chart.unit,
                          angle: -90,
                          position: "insideLeft",
                          fill: "var(--chart-axis)",
                          style: { fontSize: 11 },
                        }
                      : undefined
                  }
                />
                <Tooltip
                  content={
                    <ThemeChartTooltip unit={chart.unit} points={chart.points} />
                  }
                />
                <Legend wrapperStyle={{ fontSize: 12, color: "var(--chart-axis)" }} />
                {chart.series.map((s, idx) => (
                  <Line
                    key={s.key}
                    type="monotone"
                    dataKey={s.key}
                    name={s.label}
                    stroke={CHART_SERIES_VARS[idx % CHART_SERIES_VARS.length]}
                    strokeWidth={2}
                    dot={{ r: 4, strokeWidth: 1.5 }}
                    activeDot={{ r: 6 }}
                    connectNulls={false}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5 text-xs text-muted-foreground">
          <span>
            {chart.measurement?.name.toUpperCase() === "OD600"
              ? "OD600 shown as an optical density growth proxy without uncalibrated biomass conversion."
              : "Direct confirmed values only; missing time points remain disconnected."}
          </span>
          {hasExclusions ? (
            <span className="font-scientific">
              Excluded:{" "}
              {[
                chart.excluded.noTimestampCount > 0
                  ? `${chart.excluded.noTimestampCount} without timestamp`
                  : null,
                chart.excluded.textOnlyCount > 0
                  ? `${chart.excluded.textOnlyCount} non-numeric`
                  : null,
                chart.excluded.flaggedExcludedCount > 0
                  ? `${chart.excluded.flaggedExcludedCount} flagged`
                  : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
