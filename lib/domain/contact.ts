// Pure contact resolution (cell > experiment > measurement default > owner) arrives in Phase 3.
export function contactFor(candidates: Array<string | null | undefined>): string | null {
  for (const id of candidates) {
    if (id) return id;
  }
  return null;
}
