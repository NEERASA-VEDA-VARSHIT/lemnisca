import type { ExpectationRow, Measurement, ResultRow, Sample } from "@/lib/db/types";

export type CellStatus =
  | "done"
  | "pending"
  | "missing"
  | "flagged"
  | "not_needed"
  | "blank";

export interface CellStatusInput {
  expectation: Pick<ExpectationRow, "needed"> | null | undefined;
  result: Pick<ResultRow, "flagged"> | null | undefined;
  sample: Pick<Sample, "sampled_at">;
  measurement: Pick<Measurement, "due_hours">;
  now: Date | string | number;
}

export function computeDueAt(
  sampledAt: string | null | undefined,
  dueHours: number
): Date | null {
  if (!sampledAt) return null;
  const base = new Date(sampledAt);
  if (Number.isNaN(base.getTime())) return null;
  return new Date(base.getTime() + dueHours * 60 * 60 * 1000);
}

/**
 * Pure cell status engine (CLAUDE.md Section 9 + Phase 3 spec):
 * - Flagged result takes precedence over done.
 * - Result present (not flagged) -> done.
 * - No expectation -> blank (never auto-missing).
 * - Expectation with needed = false -> not_needed.
 * - Expected, no result, sampled_at is null -> pending.
 * - Expected, no result, now > sampled_at + due_hours -> missing, else pending.
 */
export function cellStatus({
  expectation,
  result,
  sample,
  measurement,
  now,
}: CellStatusInput): CellStatus {
  if (result) {
    return result.flagged ? "flagged" : "done";
  }

  if (!expectation) {
    return "blank";
  }

  if (!expectation.needed) {
    return "not_needed";
  }

  const dueAt = computeDueAt(sample.sampled_at, measurement.due_hours);
  if (!dueAt) {
    return "pending";
  }

  const nowMs = now instanceof Date ? now.getTime() : new Date(now).getTime();
  return nowMs > dueAt.getTime() ? "missing" : "pending";
}
