import type {
  Experiment,
  ExpectationRow,
  Measurement,
  Profile,
  ResultRow,
  Sample,
} from "@/lib/db/types";
import { contactFor, type ResolvedContact } from "./contact";
import { cellStatus, computeDueAt, type CellStatus } from "./status";

export interface SheetCell {
  sampleId: string;
  measurementId: string;
  status: CellStatus;
  primaryResult: ResultRow | null;
  allResults: ResultRow[];
  effectiveExpectation: ExpectationRow | null;
  expectationScope: "cell" | "experiment" | null;
  contact: ResolvedContact;
  dueAtIso: string | null;
}

export interface SheetRow {
  sample: Sample;
  cells: Record<string, SheetCell>;
}

export interface ExperimentSheet {
  columns: Measurement[];
  rows: SheetRow[];
  counts: Record<CellStatus, number>;
}

export function sortSamplesForSheet(samples: Sample[]): Sample[] {
  return [...samples].sort((a, b) => {
    const aTime = a.sampled_at ? new Date(a.sampled_at).getTime() : Number.NaN;
    const bTime = b.sampled_at ? new Date(b.sampled_at).getTime() : Number.NaN;
    const aValid = !Number.isNaN(aTime);
    const bValid = !Number.isNaN(bTime);

    if (aValid && bValid && aTime !== bTime) {
      return aTime - bTime;
    }
    if (aValid !== bValid) {
      return aValid ? -1 : 1; // Unknown sampling times appear last
    }
    return a.label.localeCompare(b.label);
  });
}

export interface BuildSheetInput {
  experiment: Pick<Experiment, "id" | "owner_id">;
  samples: Sample[];
  measurements: Measurement[];
  results: ResultRow[];
  expectations: ExpectationRow[];
  profiles: Profile[];
  now?: Date | string | number;
}

export function buildSheet({
  experiment,
  samples,
  measurements,
  results,
  expectations,
  profiles,
  now = new Date(),
}: BuildSheetInput): ExperimentSheet {
  const orderedSamples = sortSamplesForSheet(samples);
  const columns = [...measurements].sort((a, b) => a.name.localeCompare(b.name));
  const profilesById = new Map(profiles.map((p) => [p.id, p]));

  const expWideByMeasurement = new Map<string, ExpectationRow>();
  const cellExpectations = new Map<string, ExpectationRow>();

  for (const exp of expectations) {
    if (exp.sample_id === null) {
      expWideByMeasurement.set(exp.measurement_id, exp);
    } else {
      cellExpectations.set(`${exp.sample_id}:${exp.measurement_id}`, exp);
    }
  }

  const resultsByCell = new Map<string, ResultRow[]>();
  for (const r of results) {
    const key = `${r.sample_id}:${r.measurement_id}`;
    const list = resultsByCell.get(key) ?? [];
    list.push(r);
    resultsByCell.set(key, list);
  }

  const counts: Record<CellStatus, number> = {
    done: 0,
    pending: 0,
    missing: 0,
    flagged: 0,
    not_needed: 0,
    blank: 0,
  };

  const rows: SheetRow[] = orderedSamples.map((sample) => {
    const cells: Record<string, SheetCell> = {};

    for (const measurement of columns) {
      const key = `${sample.id}:${measurement.id}`;
      const allResults = resultsByCell.get(key) ?? [];
      const primaryResult =
        allResults.find((r) => r.is_primary) ?? allResults[0] ?? null;

      const cellExp = cellExpectations.get(key) ?? null;
      const expWide = expWideByMeasurement.get(measurement.id) ?? null;
      const effectiveExpectation = cellExp ?? expWide ?? null;
      const expectationScope = cellExp
        ? "cell"
        : expWide
          ? "experiment"
          : null;

      const status = cellStatus({
        expectation: effectiveExpectation,
        result: primaryResult,
        sample,
        measurement,
        now,
      });

      counts[status] += 1;

      const contact = contactFor({
        cellExpectation: cellExp,
        experimentExpectation: expWide,
        measurement,
        experimentOwnerId: experiment.owner_id,
        profilesById,
      });

      const dueAt =
        effectiveExpectation?.needed
          ? computeDueAt(sample.sampled_at, measurement.due_hours)
          : null;

      cells[measurement.id] = {
        sampleId: sample.id,
        measurementId: measurement.id,
        status,
        primaryResult,
        allResults,
        effectiveExpectation,
        expectationScope,
        contact,
        dueAtIso: dueAt ? dueAt.toISOString() : null,
      };
    }

    return { sample, cells };
  });

  return { columns, rows, counts };
}
