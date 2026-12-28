import { describe, expect, it } from "vitest";
import type { Measurement, ResultRow, Sample } from "@/lib/db/types";
import { buildTimeSeriesChart, getCompatibleMeasurements } from "@/lib/domain/chart";

const MEASUREMENTS: Measurement[] = [
  { id: "m-od", name: "OD600", unit: "AU", aliases: [], contact_id: null, due_hours: 24 },
  { id: "m-glc", name: "Glucose", unit: "g/L", aliases: [], contact_id: null, due_hours: 24 },
  { id: "m-ace", name: "Acetate", unit: "g/L", aliases: [], contact_id: null, due_hours: 24 },
];

const SAMPLES: Sample[] = [
  {
    id: "s-2",
    experiment_id: "e-1",
    label: "4.10",
    vessel: "Flask-A",
    sampled_at: "2026-12-01T10:30:00Z",
    extra: {},
  },
  {
    id: "s-1",
    experiment_id: "e-1",
    label: "4.1",
    vessel: "Flask-A",
    sampled_at: "2026-12-01T04:30:00Z",
    extra: {},
  },
  {
    id: "s-gap",
    experiment_id: "e-1",
    label: "4.5",
    vessel: "Flask-A",
    sampled_at: "2026-12-01T07:30:00Z",
    extra: {},
  },
  {
    id: "s-b1",
    experiment_id: "e-1",
    label: "B1",
    vessel: "Flask-B",
    sampled_at: "2026-12-01T04:30:00Z",
    extra: {},
  },
  {
    id: "s-null",
    experiment_id: "e-1",
    label: "T_unknown",
    vessel: "Flask-A",
    sampled_at: null,
    extra: {},
  },
];

function res(overrides: Partial<ResultRow>): ResultRow {
  return {
    id: "r",
    sample_id: "s-1",
    measurement_id: "m-od",
    raw_value: 1,
    dilution: 1,
    value: 1,
    value_text: null,
    unit: "AU",
    upload_id: null,
    is_primary: true,
    flagged: false,
    extra: {},
    created_by: null,
    created_at: "2026-12-01T05:00:00Z",
    ...overrides,
  };
}

describe("Phase 6 time-series chart builder", () => {
  it("plots chronological numeric primary values, keeps gaps as null, and excludes null-time/text/flagged/non-primary", () => {
    const results: ResultRow[] = [
      res({ id: "r1", sample_id: "s-1", value: 0.4 }),
      res({ id: "r1-old", sample_id: "s-1", value: 0.2, is_primary: false }),
      res({ id: "r2", sample_id: "s-2", value: 1.8 }),
      res({ id: "r-b1", sample_id: "s-b1", value: 0.5 }),
      res({ id: "r-null", sample_id: "s-null", value: 0.9 }), // no sampled_at
      res({ id: "r-gap", sample_id: "s-gap", value: null, value_text: "ND" }), // text-only
    ];

    const chart = buildTimeSeriesChart({
      samples: SAMPLES,
      measurements: MEASUREMENTS,
      results,
      measurementId: "m-od",
    });

    expect(chart.unit).toBe("AU");
    expect(chart.series.map((s) => s.label)).toEqual(["Flask-A", "Flask-B"]);
    expect(chart.points).toHaveLength(3); // 04:30, 07:30, 10:30 (sorted ascending)
    expect(chart.points[0]["Flask-A"]).toBe(0.4);
    expect(chart.points[0]["Flask-B"]).toBe(0.5);
    expect(chart.points[1]["Flask-A"]).toBeNull(); // missing-data gap preserved!
    expect(chart.points[2]["Flask-A"]).toBe(1.8);
    expect(chart.excluded).toEqual({
      noTimestampCount: 1,
      textOnlyCount: 1,
      flaggedExcludedCount: 0,
    });
  });

  it("allows secondary overlay only for identically matching units", () => {
    const compat = getCompatibleMeasurements(MEASUREMENTS[1], MEASUREMENTS);
    expect(compat.map((m) => m.id)).toEqual(["m-ace"]); // Glucose + Acetate both g/L, not OD600 (AU)

    const chart = buildTimeSeriesChart({
      samples: [SAMPLES[1]],
      measurements: MEASUREMENTS,
      results: [
        res({ id: "rg", sample_id: "s-1", measurement_id: "m-glc", value: 15, unit: "g/L" }),
        res({ id: "ra", sample_id: "s-1", measurement_id: "m-ace", value: 2.1, unit: "g/L" }),
        res({ id: "ro", sample_id: "s-1", measurement_id: "m-od", value: 0.9, unit: "AU" }),
      ],
      measurementId: "m-glc",
      compareMeasurementId: "m-od", // incompatible unit -> must be ignored!
    });

    expect(chart.series.map((s) => s.measurementId)).toEqual(["m-glc"]);

    const flaggedChart = buildTimeSeriesChart({
      samples: [SAMPLES[1]],
      measurements: MEASUREMENTS,
      results: [res({ id: "rf", sample_id: "s-1", measurement_id: "m-od", value: 99, flagged: true })],
      measurementId: "m-od",
      includeFlagged: false,
    });
    expect(flaggedChart.excluded.flaggedExcludedCount).toBe(1);
    expect(flaggedChart.points[0]["Flask-A"]).toBeNull();
  });
});
