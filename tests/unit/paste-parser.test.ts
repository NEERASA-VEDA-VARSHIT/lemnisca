import { describe, expect, it } from "vitest";
import type { Measurement, Sample } from "@/lib/db/types";
import { formatIst, parseIstToUtcIso } from "@/lib/domain/time";
import { parsePastedResults } from "@/lib/parsers/paste";

const SAMPLES: Pick<Sample, "id" | "label">[] = [
  { id: "s1", label: "4.1" },
  { id: "s2", label: "4.10" },
  { id: "s3", label: "T_unknown" },
];

const MEASUREMENTS: Measurement[] = [
  {
    id: "m1",
    name: "OD600",
    unit: "AU",
    aliases: ["OD", "Optical Density"],
    contact_id: null,
    due_hours: 24,
  },
  {
    id: "m2",
    name: "Glucose",
    unit: "g/L",
    aliases: ["Glc"],
    contact_id: null,
    due_hours: 48,
  },
];

describe("Phase 2 paste parser & IST time helpers", () => {
  it("keeps '4.1' and '4.10' distinct, matches aliases, and applies dilution", () => {
    const pasted = [
      "sample\tmeasurement\tvalue\tdilution\tnote",
      "4.1\tOD\t0.45\t10\tdiluted 10x",
      "4.10\tGlc\t12.5\t\t",
      "T_unknown\tOD600\tND\t1\tbelow detection",
    ].join("\n");

    const rows = parsePastedResults(pasted, SAMPLES, MEASUREMENTS);
    expect(rows).toHaveLength(3);

    expect(rows[0].sampleId).toBe("s1");
    expect(rows[0].measurementId).toBe("m1");
    expect(rows[0].rawValue).toBe(0.45);
    expect(rows[0].dilution).toBe(10);
    expect(rows[0].computedValue).toBeCloseTo(4.5);
    expect(rows[0].unit).toBe("AU");
    expect(rows[0].error).toBeNull();

    expect(rows[1].sampleId).toBe("s2");
    expect(rows[1].measurementId).toBe("m2");
    expect(rows[1].computedValue).toBe(12.5);
    expect(rows[1].error).toBeNull();

    expect(rows[2].sampleId).toBe("s3");
    expect(rows[2].rawValue).toBeNull();
    expect(rows[2].valueText).toBe("ND");
    expect(rows[2].error).toBeNull();
  });

  it("never guesses unknown samples or measurements", () => {
    const pasted = "4.2,OD600,1.2\n4.1,UnknownMetric,3.4";
    const rows = parsePastedResults(pasted, SAMPLES, MEASUREMENTS);

    expect(rows[0].sampleId).toBeNull();
    expect(rows[0].error).toContain('Unknown sample "4.2"');

    expect(rows[1].measurementId).toBeNull();
    expect(rows[1].error).toContain('Unknown measurement "UnknownMetric"');
  });

  it("converts IST input to UTC ISO and formats UTC as IST", () => {
    const utc = parseIstToUtcIso("2026-12-01T10:00");
    expect(utc).toBe("2026-12-01T04:30:00.000Z");
    expect(formatIst(utc)).toContain("IST");
    expect(parseIstToUtcIso("")).toBeNull();
  });
});
