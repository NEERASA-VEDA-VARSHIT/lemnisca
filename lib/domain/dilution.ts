export function finalValue(raw: number | null, dilution = 1): number | null {
  if (raw === null || Number.isNaN(raw)) return null;
  return raw * dilution;
}
