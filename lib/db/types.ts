export type UserRole = "admin" | "member";

export type UploadState =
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
