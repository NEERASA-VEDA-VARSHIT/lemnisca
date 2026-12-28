import type {
  Experiment,
  ExpectationRow,
  Measurement,
  Profile,
  ResultRow,
  Sample,
  SuggestionRow,
  UploadRow,
} from "@/lib/db/types";
import { buildSheet } from "@/lib/domain/sheet";
import { formatIst } from "@/lib/domain/time";

export interface CommentContextRow {
  id: string;
  result_id: string | null;
  author_name: string | null;
  body: string;
  created_at: string;
}

export interface ExperimentEvidencePackage {
  experiment: {
    id: string;
    code: string;
    name: string;
    human_summary: string | null;
    owner_name: string | null;
  };
  samples: Array<{
    id: string;
    label: string;
    vessel: string | null;
    sampled_at_ist: string;
  }>;
  measurements: Array<{
    id: string;
    name: string;
    unit: string | null;
    aliases: string[];
    due_hours: number;
  }>;
  confirmed_results: Array<{
    id: string;
    sample_id: string;
    sample_label: string;
    measurement_id: string;
    measurement_name: string;
    raw_value: number | null;
    dilution: number;
    value: number | null;
    value_text: string | null;
    unit: string | null;
    flagged: boolean;
    upload_id: string | null;
  }>;
  gaps: Array<{
    sample_id: string;
    sample_label: string;
    measurement_id: string;
    measurement_name: string;
    status: "missing" | "pending";
    contact_name: string | null;
  }>;
  uploads: Array<{
    id: string;
    filename: string;
    mime: string | null;
    state: string;
    error: string | null;
    document_summary: string | null;
    arw_meta: Record<string, string> | null;
    unresolved_questions: string[];
  }>;
  comments: CommentContextRow[];
}

export function buildExperimentEvidencePackage(input: {
  experiment: Experiment;
  samples: Sample[];
  measurements: Measurement[];
  results: ResultRow[];
  expectations: ExpectationRow[];
  uploads: UploadRow[];
  suggestionsByUploadId?: Map<string, SuggestionRow>;
  comments?: Array<{
    id: string;
    result_id: string | null;
    author_id: string | null;
    body: string;
    created_at: string;
  }>;
  profiles: Profile[];
  now?: Date;
}): ExperimentEvidencePackage {
  const profileMap = new Map(input.profiles.map((p) => [p.id, p.name]));
  const sampleMap = new Map(input.samples.map((s) => [s.id, s]));
  const measMap = new Map(input.measurements.map((m) => [m.id, m]));

  const sheet = buildSheet({
    experiment: input.experiment,
    samples: input.samples,
    measurements: input.measurements,
    results: input.results,
    expectations: input.expectations,
    profiles: input.profiles,
    now: input.now ?? new Date(),
  });

  const gaps: ExperimentEvidencePackage["gaps"] = [];
  for (const row of sheet.rows) {
    for (const meas of sheet.columns) {
      const cell = row.cells[meas.id];
      if (cell.status === "missing" || cell.status === "pending") {
        gaps.push({
          sample_id: row.sample.id,
          sample_label: row.sample.label,
          measurement_id: meas.id,
          measurement_name: meas.name,
          status: cell.status,
          contact_name: cell.contact.contactName,
        });
      }
    }
  }

  return {
    experiment: {
      id: input.experiment.id,
      code: input.experiment.code,
      name: input.experiment.name,
      human_summary: input.experiment.human_summary,
      owner_name: input.experiment.owner_id
        ? profileMap.get(input.experiment.owner_id) ?? null
        : null,
    },
    samples: sheet.rows.map(({ sample }) => ({
      id: sample.id,
      label: sample.label,
      vessel: sample.vessel,
      sampled_at_ist: sample.sampled_at ? formatIst(sample.sampled_at) : "Unknown",
    })),
    measurements: input.measurements.map((m) => ({
      id: m.id,
      name: m.name,
      unit: m.unit,
      aliases: m.aliases,
      due_hours: m.due_hours,
    })),
    confirmed_results: input.results
      .filter((r) => r.is_primary)
      .map((r) => ({
        id: r.id,
        sample_id: r.sample_id,
        sample_label: sampleMap.get(r.sample_id)?.label ?? r.sample_id,
        measurement_id: r.measurement_id,
        measurement_name: measMap.get(r.measurement_id)?.name ?? r.measurement_id,
        raw_value: r.raw_value,
        dilution: r.dilution,
        value: r.value,
        value_text: r.value_text,
        unit: r.unit,
        flagged: r.flagged,
        upload_id: r.upload_id,
      })),
    gaps,
    uploads: input.uploads.map((u) => {
      const sug = input.suggestionsByUploadId?.get(u.id);
      return {
        id: u.id,
        filename: u.filename,
        mime: u.mime,
        state: u.state,
        error: u.error,
        document_summary: sug?.payload.documentSummary ?? sug?.payload.note ?? null,
        arw_meta: sug?.payload.arwMeta ?? null,
        unresolved_questions: sug?.payload.unresolvedQuestions ?? [],
      };
    }),
    comments: (input.comments ?? []).map((c) => ({
      id: c.id,
      result_id: c.result_id,
      author_name: c.author_id ? profileMap.get(c.author_id) ?? null : null,
      body: c.body,
      created_at: c.created_at,
    })),
  };
}
