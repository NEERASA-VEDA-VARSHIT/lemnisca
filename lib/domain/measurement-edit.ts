export function normalizeMeasurementUnit(unit?: string | null): string | null {
  if (unit === null || unit === undefined) return null;
  const trimmed = unit.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function canChangeMeasurementUnit(input: {
  currentUnit: string | null;
  nextUnit?: string | null;
  existingResultCount: number;
}): { ok: true; unitChanged: boolean } | { ok: false; unitChanged: true; error: string } {
  const prev = normalizeMeasurementUnit(input.currentUnit);
  const next = normalizeMeasurementUnit(input.nextUnit);

  if (prev === next) {
    return { ok: true, unitChanged: false };
  }

  if (input.existingResultCount > 0) {
    return {
      ok: false,
      unitChanged: true,
      error:
        "Unit cannot be changed because existing results use this measurement. Changing a unit does not convert recorded values; create a new measurement instead.",
    };
  }

  return { ok: true, unitChanged: true };
}
