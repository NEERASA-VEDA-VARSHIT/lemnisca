export type UserRole = "admin" | "member";

export type UploadState =
  | "uploading"
  | "stored"
  | "reading"
  | "needs_review"
  | "confirmed"
  | "unsorted"
  | "failed";

export interface Profile {
  id: string;
  name: string;
  role: UserRole;
}

export interface Project {
  id: string;
  name: string;
  description: string | null;
  created_by: string | null;
  created_at: string;
}

export interface Experiment {
  id: string;
  project_id: string;
  code: string;
  name: string;
  owner_id: string | null;
  human_summary: string | null;
  created_at: string;
}

export interface Sample {
  id: string;
  experiment_id: string;
  label: string;
  vessel: string | null;
  sampled_at: string | null;
  extra: Record<string, unknown>;
}

export interface Measurement {
  id: string;
  name: string;
  unit: string | null;
  aliases: string[];
  contact_id: string | null;
  due_hours: number;
}

export interface ResultRow {
  id: string;
  sample_id: string;
  measurement_id: string;
  raw_value: number | null;
  dilution: number;
  value: number | null;
  value_text: string | null;
  unit: string | null;
  upload_id: string | null;
  is_primary: boolean;
  flagged: boolean;
  extra: Record<string, unknown>;
  created_by: string | null;
  created_at: string;
}

export interface ExpectationRow {
  id: string;
  experiment_id: string;
  sample_id: string | null;
  measurement_id: string;
  needed: boolean;
  contact_id: string | null;
}

export interface AuditLogRow {
  id: number;
  table_name: string | null;
  record_id: string | null;
  old: Record<string, unknown> | null;
  new: Record<string, unknown> | null;
  user_id: string | null;
  at: string;
}

export interface UploadRow {
  id: string;
  experiment_id: string;
  path: string;
  filename: string;
  mime: string | null;
  sha256: string | null;
  size_bytes: number | null;
  uploader_id: string | null;
  state: UploadState;
  error: string | null;
  created_at: string;
}

export interface SuggestionItemPayload {
  rowIndex: number;
  sourceLocation: string;
  extractedSampleLabel: string | null;
  extractedMeasurement: string | null;
  rawValue: number | null;
  valueText: string | null;
  dilution: number;
  unit: string | null;
  note: string | null;
  evidence?: string | null;
  confidence?: number;
  matched?: boolean;
  proposedSampleId: string | null;
  proposedMeasurementId: string | null;
  warnings: string[];
  decision: "confirm" | "skip";
}

export interface SuggestionPayload {
  kind: "table" | "arw_signal" | "manual_only" | "ai_extracted";
  parser: string;
  promptVersion?: string;
  documentSummary?: string;
  unresolvedQuestions?: string[];
  sheetNames?: string[];
  selectedSheet?: string;
  headers?: string[];
  previewRows?: string[][];
  mapping?: {
    sampleCol: number;
    measurementCol: number;
    valueCol: number;
    dilutionCol: number | null;
    unitCol: number | null;
    noteCol: number | null;
  };
  arwMeta?: Record<string, string>;
  note?: string;
  items: SuggestionItemPayload[];
}

export interface SuggestionRow {
  id: string;
  upload_id: string;
  payload: SuggestionPayload;
  model: string | null;
  created_at: string;
}

export interface SummaryRow {
  id: string;
  experiment_id: string;
  sentences: import("@/lib/ai/schemas").StoredOverviewPayload;
  model: string | null;
  stale: boolean;
  created_at: string;
}
