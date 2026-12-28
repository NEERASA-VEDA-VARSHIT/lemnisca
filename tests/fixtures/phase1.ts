export const ALL_TABLES = [
  "profiles",
  "projects",
  "experiments",
  "samples",
  "measurements",
  "uploads",
  "suggestions",
  "results",
  "expectations",
  "comments",
  "summaries",
  "audit_log",
] as const;

export const MADE_UP_SAMPLES = [
  { label: "4.1", vessel: "Flask-A", sampled_at: "2026-12-01T04:30:00Z" },
  { label: "4.10", vessel: "Flask-A", sampled_at: "2026-12-01T10:30:00Z" },
  { label: "T_unknown", vessel: "Flask-B", sampled_at: null },
] as const;
