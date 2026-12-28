export type CellStatus =
  | "done"
  | "pending"
  | "missing"
  | "flagged"
  | "not_needed"
  | "blank";

// Full pure cellStatus implementation arrives in Phase 3.
export function cellStatus(): CellStatus {
  return "blank";
}
