const IST_FORMATTER = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "short",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export function formatIst(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return `${IST_FORMATTER.format(date)} IST`;
}

/**
 * Converts an HTML datetime-local value (assumed IST, UTC+05:30) or ISO string to UTC ISO.
 * Never guesses a date when blank or invalid.
 */
export function parseIstToUtcIso(input: string | null | undefined): string | null {
  const trimmed = (input ?? "").trim();
  if (!trimmed) return null;

  // Already has timezone offset or Z
  if (/([zZ]|[+-]\d{2}:?\d{2})$/.test(trimmed)) {
    const parsed = new Date(trimmed);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }

  // datetime-local format: YYYY-MM-DDTHH:mm or YYYY-MM-DD HH:mm
  const normalized = trimmed.replace(" ", "T");
  const candidate = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(normalized)
    ? `${normalized}+05:30`
    : trimmed;

  const parsed = new Date(candidate);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}
