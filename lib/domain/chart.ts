import type { Measurement, ResultRow, Sample } from "@/lib/db/types";
import { formatIst } from "./time";

export interface ChartSeriesMeta {
  key: string;
  label: string;
  measurementId: string;
  measurementName: string;
  unit: string | null;
  vessel: string;
}

export interface ChartPoint {
  timestampMs: number;
  timeIst: string;
  sampleLabels: string[];
  [seriesKey: string]: number | string | string[] | null;
}

export interface TimeSeriesChartData {
  measurement: Measurement | null;
  unit: string | null;
  compatibleMeasurements: Measurement[];
  series: ChartSeriesMeta[];
  points: ChartPoint[];
  excluded: {
    noTimestampCount: number;
    textOnlyCount: number;
    flaggedExcludedCount: number;
  };
}

export function getCompatibleMeasurements(
  primary: Measurement | null | undefined,
  allMeasurements: Measurement[]
): Measurement[] {
  if (!primary || !primary.unit) return [];
  const normUnit = primary.unit.trim().toLowerCase();
  if (!normUnit) return [];
  return allMeasurements.filter(
    (m) => m.id !== primary.id && (m.unit ?? "").trim().toLowerCase() === normUnit
  );
}

export function buildTimeSeriesChart(input: {
  samples: Sample[];
  measurements: Measurement[];
  results: ResultRow[];
  measurementId: string;
  compareMeasurementId?: string | null;
  includeFlagged?: boolean;
}): TimeSeriesChartData {
  const measurement =
    input.measurements.find((m) => m.id === input.measurementId) ?? null;

  if (!measurement) {
    return {
      measurement: null,
      unit: null,
      compatibleMeasurements: [],
      series: [],
      points: [],
      excluded: {
        noTimestampCount: 0,
        textOnlyCount: 0,
        flaggedExcludedCount: 0,
      },
    };
  }

  const compatibleMeasurements = getCompatibleMeasurements(
    measurement,
    input.measurements
  );
  const compareMeasurement =
    input.compareMeasurementId &&
    compatibleMeasurements.some((m) => m.id === input.compareMeasurementId)
      ? compatibleMeasurements.find((m) => m.id === input.compareMeasurementId) ?? null
      : null;

  const activeMeasurements = compareMeasurement
    ? [measurement, compareMeasurement]
    : [measurement];
  const activeMeasIds = new Set(activeMeasurements.map((m) => m.id));

  const primaryResultsByCell = new Map<string, ResultRow>();
  for (const r of input.results) {
    if (!r.is_primary) continue;
    if (!activeMeasIds.has(r.measurement_id)) continue;
    primaryResultsByCell.set(`${r.sample_id}:${r.measurement_id}`, r);
  }

  let noTimestampCount = 0;
  let textOnlyCount = 0;
  let flaggedExcludedCount = 0;

  // Group timed samples chronologically by UTC millisecond timestamp
  const pointsByTime = new Map<
    number,
    { timestampMs: number; timeIst: string; sampleLabels: Set<string>; values: Map<string, number | null> }
  >();
  const seriesMap = new Map<string, ChartSeriesMeta>();

  for (const sample of input.samples) {
    const vessel = sample.vessel?.trim() || "Unassigned";
    const parsedTime = sample.sampled_at ? new Date(sample.sampled_at).getTime() : Number.NaN;

    if (Number.isNaN(parsedTime)) {
      for (const m of activeMeasurements) {
        if (primaryResultsByCell.has(`${sample.id}:${m.id}`)) {
          noTimestampCount += 1;
        }
      }
      continue;
    }

    let bucket = pointsByTime.get(parsedTime);
    if (!bucket) {
      bucket = {
        timestampMs: parsedTime,
        timeIst: formatIst(sample.sampled_at),
        sampleLabels: new Set<string>(),
        values: new Map<string, number | null>(),
      };
      pointsByTime.set(parsedTime, bucket);
    }
    bucket.sampleLabels.add(sample.label);

    for (const m of activeMeasurements) {
      const seriesKey = compareMeasurement
        ? `${vessel}::${m.id}`
        : vessel;
      const seriesLabel = compareMeasurement
        ? `${vessel} · ${m.name}`
        : vessel;

      if (!seriesMap.has(seriesKey)) {
        seriesMap.set(seriesKey, {
          key: seriesKey,
          label: seriesLabel,
          measurementId: m.id,
          measurementName: m.name,
          unit: m.unit,
          vessel,
        });
      }

      const res = primaryResultsByCell.get(`${sample.id}:${m.id}`);
      if (!res) {
        if (!bucket.values.has(seriesKey)) {
          bucket.values.set(seriesKey, null);
        }
        continue;
      }

      if (res.flagged && !input.includeFlagged) {
        flaggedExcludedCount += 1;
        if (!bucket.values.has(seriesKey)) {
          bucket.values.set(seriesKey, null);
        }
        continue;
      }

      if (res.value === null || Number.isNaN(Number(res.value))) {
        textOnlyCount += 1;
        if (!bucket.values.has(seriesKey)) {
          bucket.values.set(seriesKey, null);
        }
        continue;
      }

      bucket.values.set(seriesKey, Number(res.value));
    }
  }

  const series = Array.from(seriesMap.values()).sort((a, b) =>
    a.label.localeCompare(b.label)
  );

  const sortedTimes = Array.from(pointsByTime.keys()).sort((a, b) => a - b);
  const points: ChartPoint[] = sortedTimes.map((ts) => {
    const bucket = pointsByTime.get(ts)!;
    const row: ChartPoint = {
      timestampMs: bucket.timestampMs,
      timeIst: bucket.timeIst,
      sampleLabels: Array.from(bucket.sampleLabels),
    };
    for (const s of series) {
      row[s.key] = bucket.values.get(s.key) ?? null;
    }
    return row;
  });

  return {
    measurement,
    unit: measurement.unit,
    compatibleMeasurements,
    series,
    points,
    excluded: {
      noTimestampCount,
      textOnlyCount,
      flaggedExcludedCount,
    },
  };
}
