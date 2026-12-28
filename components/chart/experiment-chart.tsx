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
import { buildTimeSeriesChart } from "@/lib/domain/chart";
import { formatIst } from "@/lib/domain/time";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

const LINE_COLORS = [
  "#0f766e",
  "#2563eb",
  "#d97706",
  "#dc2626",
  "#7c3aed",
  "#059669",
];

function formatShortIstTick(ms: number): string {
  const iso = new Date(ms).toISOString();
  const formatted = formatIst(iso);
  return formatted.replace(" IST", "");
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

  return (
    <Card id="experiment-chart">
      <CardHeader className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <CardTitle>Time-series chart</CardTitle>
            <CardDescription>
              Confirmed primary numeric values plotted against sample timestamps (IST). Missing observations stay as gaps; incompatible units are never mixed.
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
                <Label htmlFor="chart-compare">
                  Compare ({chart.unit})
                </Label>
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

            <label className="flex items-center gap-2 pb-2 text-xs">
              <input
                type="checkbox"
                checked={includeFlagged}
                onChange={(e) => setIncludeFlagged(e.target.checked)}
              />
              Include flagged
            </label>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        {measurements.length === 0 ? (
          <p className="text-sm text-muted-foreground">No measurements configured.</p>
        ) : !hasNumericPoint ? (
          <p className="text-sm text-muted-foreground">
            No plottable numeric values with timestamps for{" "}
            <strong>{chart.measurement?.name ?? "this measurement"}</strong> yet.
          </p>
        ) : (
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={chart.points}
                margin={{ top: 10, right: 20, bottom: 10, left: 10 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis
                  dataKey="timestampMs"
                  type="number"
                  scale="time"
                  domain={["dataMin", "dataMax"]}
                  tickFormatter={formatShortIstTick}
                  tick={{ fontSize: 11 }}
                />
                <YAxis
                  tick={{ fontSize: 11 }}
                  label={
                    chart.unit
                      ? {
                          value: chart.unit,
                          angle: -90,
                          position: "insideLeft",
                          style: { fontSize: 11 },
                        }
                      : undefined
                  }
                />
                <Tooltip
                  labelFormatter={(val) => {
                    const pt = chart.points.find((p) => p.timestampMs === Number(val));
                    const sampleStr = pt?.sampleLabels?.length
                      ? ` · Sample ${pt.sampleLabels.join(", ")}`
                      : "";
                    return `${formatIst(new Date(Number(val)).toISOString())}${sampleStr}`;
                  }}
                  formatter={(value, name) => [
                    `${value}${chart.unit ? ` ${chart.unit}` : ""}`,
                    String(name),
                  ]}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                {chart.series.map((s, idx) => (
                  <Line
                    key={s.key}
                    type="monotone"
                    dataKey={s.key}
                    name={s.label}
                    stroke={LINE_COLORS[idx % LINE_COLORS.length]}
                    strokeWidth={2}
                    dot={{ r: 4 }}
                    activeDot={{ r: 6 }}
                    connectNulls={false}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}

        {(chart.excluded.noTimestampCount > 0 ||
          chart.excluded.textOnlyCount > 0 ||
          chart.excluded.flaggedExcludedCount > 0) && (
          <p className="text-xs text-muted-foreground">
            Excluded from plot:{" "}
            {chart.excluded.noTimestampCount > 0
              ? `${chart.excluded.noTimestampCount} without sampled time`
              : ""}
            {chart.excluded.noTimestampCount > 0 &&
            (chart.excluded.textOnlyCount > 0 ||
              chart.excluded.flaggedExcludedCount > 0)
              ? " · "
              : ""}
            {chart.excluded.textOnlyCount > 0
              ? `${chart.excluded.textOnlyCount} non-numeric reading(s)`
              : ""}
            {chart.excluded.textOnlyCount > 0 &&
            chart.excluded.flaggedExcludedCount > 0
              ? " · "
              : ""}
            {chart.excluded.flaggedExcludedCount > 0
              ? `${chart.excluded.flaggedExcludedCount} flagged reading(s)`
              : ""}
            .
          </p>
        )}
      </CardContent>
    </Card>
  );
}
