import { createSupabaseServerClient } from "./client";
import type {
  AuditLogRow,
  ExpectationRow,
  Experiment,
  Measurement,
  Profile,
  Project,
  ResultRow,
  Sample,
  SuggestionRow,
  UploadRow,
} from "./types";

export async function getCurrentProfile(): Promise<{
  userId: string;
  email: string | null;
  profile: Profile | null;
} | null> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, name, role")
    .eq("id", user.id)
    .maybeSingle<Profile>();

  return {
    userId: user.id,
    email: user.email ?? null,
    profile: profile ?? null,
  };
}

export async function listProjects(): Promise<Project[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("projects")
    .select("id, name, description, created_by, created_at")
    .order("created_at", { ascending: false });

  if (error) throw error;
  return (data ?? []) as Project[];
}

export async function getProjectDetail(projectId: string): Promise<{
  project: Project | null;
  experiments: Experiment[];
  profiles: Profile[];
}> {
  const supabase = await createSupabaseServerClient();

  const [projRes, expRes, profRes] = await Promise.all([
    supabase
      .from("projects")
      .select("id, name, description, created_by, created_at")
      .eq("id", projectId)
      .maybeSingle<Project>(),
    supabase
      .from("experiments")
      .select("id, project_id, code, name, owner_id, human_summary, created_at")
      .eq("project_id", projectId)
      .order("created_at", { ascending: false }),
    supabase.from("profiles").select("id, name, role").order("name"),
  ]);

  if (projRes.error) throw projRes.error;
  if (expRes.error) throw expRes.error;
  if (profRes.error) throw profRes.error;

  return {
    project: projRes.data ?? null,
    experiments: (expRes.data ?? []) as Experiment[],
    profiles: (profRes.data ?? []) as Profile[],
  };
}

export async function getExperimentDetail(experimentId: string): Promise<{
  experiment: Experiment | null;
  project: Project | null;
  samples: Sample[];
  measurements: Measurement[];
  results: ResultRow[];
  expectations: ExpectationRow[];
  uploads: UploadRow[];
  profiles: Profile[];
  auditLogs: AuditLogRow[];
}> {
  const supabase = await createSupabaseServerClient();

  const { data: experiment, error: expErr } = await supabase
    .from("experiments")
    .select("id, project_id, code, name, owner_id, human_summary, created_at")
    .eq("id", experimentId)
    .maybeSingle<Experiment>();

  if (expErr) throw expErr;
  if (!experiment) {
    return {
      experiment: null,
      project: null,
      samples: [],
      measurements: [],
      results: [],
      expectations: [],
      uploads: [],
      profiles: [],
      auditLogs: [],
    };
  }

  const [projRes, sampRes, measRes, expctRes, uploadRes, profRes, auditRes] =
    await Promise.all([
      supabase
        .from("projects")
        .select("id, name, description, created_by, created_at")
        .eq("id", experiment.project_id)
        .maybeSingle<Project>(),
      supabase
        .from("samples")
        .select("id, experiment_id, label, vessel, sampled_at, extra")
        .eq("experiment_id", experimentId)
        .order("sampled_at", { ascending: true, nullsFirst: false })
        .order("label", { ascending: true }),
      supabase
        .from("measurements")
        .select("id, name, unit, aliases, contact_id, due_hours")
        .order("name"),
      supabase
        .from("expectations")
        .select("id, experiment_id, sample_id, measurement_id, needed, contact_id")
        .eq("experiment_id", experimentId),
      supabase
        .from("uploads")
        .select(
          "id, experiment_id, path, filename, mime, sha256, size_bytes, uploader_id, state, error, created_at"
        )
        .eq("experiment_id", experimentId)
        .order("created_at", { ascending: false }),
      supabase.from("profiles").select("id, name, role").order("name"),
      supabase
        .from("audit_log")
        .select("id, table_name, record_id, old, new, user_id, at")
        .order("at", { ascending: false })
        .limit(150),
    ]);

  if (projRes.error) throw projRes.error;
  if (sampRes.error) throw sampRes.error;
  if (measRes.error) throw measRes.error;
  if (expctRes.error) throw expctRes.error;
  if (uploadRes.error) throw uploadRes.error;
  if (profRes.error) throw profRes.error;
  if (auditRes.error) throw auditRes.error;

  const samples = (sampRes.data ?? []) as Sample[];
  const expectations = (expctRes.data ?? []) as ExpectationRow[];
  const uploads = (uploadRes.data ?? []) as UploadRow[];
  const sampleIds = samples.map((s) => s.id);
  const sampleIdSet = new Set(sampleIds);

  let results: ResultRow[] = [];
  if (sampleIds.length > 0) {
    const { data: resData, error: resErr } = await supabase
      .from("results")
      .select(
        "id, sample_id, measurement_id, raw_value, dilution, value, value_text, unit, upload_id, is_primary, flagged, extra, created_by, created_at"
      )
      .in("sample_id", sampleIds)
      .order("created_at", { ascending: false });
    if (resErr) throw resErr;
    results = (resData ?? []) as ResultRow[];
  }

  const relevantIds = new Set<string>([
    experiment.id,
    ...sampleIds,
    ...expectations.map((e) => e.id),
    ...uploads.map((u) => u.id),
    ...results.map((r) => r.id),
  ]);

  const auditLogs = ((auditRes.data ?? []) as AuditLogRow[]).filter((row) => {
    if (row.record_id && relevantIds.has(row.record_id)) return true;
    const oldExp = row.old?.experiment_id;
    const newExp = row.new?.experiment_id;
    if (oldExp === experiment.id || newExp === experiment.id) return true;
    const oldSamp = row.old?.sample_id;
    const newSamp = row.new?.sample_id;
    if (
      (typeof oldSamp === "string" && sampleIdSet.has(oldSamp)) ||
      (typeof newSamp === "string" && sampleIdSet.has(newSamp))
    ) {
      return true;
    }
    return false;
  });

  return {
    experiment,
    project: projRes.data ?? null,
    samples,
    measurements: (measRes.data ?? []) as Measurement[],
    results,
    expectations,
    uploads,
    profiles: (profRes.data ?? []) as Profile[],
    auditLogs,
  };
}

export async function getUploadReviewData(uploadId: string): Promise<{
  upload: UploadRow | null;
  experiment: Experiment | null;
  samples: Sample[];
  measurements: Measurement[];
  suggestion: SuggestionRow | null;
  confirmedResults: ResultRow[];
  duplicateUploads: UploadRow[];
}> {
  const supabase = await createSupabaseServerClient();
  const { data: upload, error: upErr } = await supabase
    .from("uploads")
    .select(
      "id, experiment_id, path, filename, mime, sha256, size_bytes, uploader_id, state, error, created_at"
    )
    .eq("id", uploadId)
    .maybeSingle<UploadRow>();

  if (upErr) throw upErr;
  if (!upload) {
    return {
      upload: null,
      experiment: null,
      samples: [],
      measurements: [],
      suggestion: null,
      confirmedResults: [],
      duplicateUploads: [],
    };
  }

  const [expRes, sampRes, measRes, sugRes, resRes, dupRes] = await Promise.all([
    supabase
      .from("experiments")
      .select("id, project_id, code, name, owner_id, human_summary, created_at")
      .eq("id", upload.experiment_id)
      .maybeSingle<Experiment>(),
    supabase
      .from("samples")
      .select("id, experiment_id, label, vessel, sampled_at, extra")
      .eq("experiment_id", upload.experiment_id)
      .order("sampled_at", { ascending: true, nullsFirst: false })
      .order("label", { ascending: true }),
    supabase
      .from("measurements")
      .select("id, name, unit, aliases, contact_id, due_hours")
      .order("name"),
    supabase
      .from("suggestions")
      .select("id, upload_id, payload, model, created_at")
      .eq("upload_id", upload.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle<SuggestionRow>(),
    supabase
      .from("results")
      .select(
        "id, sample_id, measurement_id, raw_value, dilution, value, value_text, unit, upload_id, is_primary, flagged, extra, created_by, created_at"
      )
      .eq("upload_id", upload.id)
      .order("created_at", { ascending: true }),
    upload.sha256
      ? supabase
          .from("uploads")
          .select(
            "id, experiment_id, path, filename, mime, sha256, size_bytes, uploader_id, state, error, created_at"
          )
          .eq("experiment_id", upload.experiment_id)
          .eq("sha256", upload.sha256)
          .neq("id", upload.id)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (expRes.error) throw expRes.error;
  if (sampRes.error) throw sampRes.error;
  if (measRes.error) throw measRes.error;
  if (sugRes.error) throw sugRes.error;
  if (resRes.error) throw resRes.error;
  if (dupRes.error) throw dupRes.error;

  return {
    upload,
    experiment: expRes.data ?? null,
    samples: (sampRes.data ?? []) as Sample[],
    measurements: (measRes.data ?? []) as Measurement[],
    suggestion: sugRes.data ?? null,
    confirmedResults: (resRes.data ?? []) as ResultRow[],
    duplicateUploads: (dupRes.data ?? []) as UploadRow[],
  };
}

export async function listAdminData(): Promise<{
  measurements: Measurement[];
  profiles: Profile[];
}> {
  const supabase = await createSupabaseServerClient();
  const [measRes, profRes] = await Promise.all([
    supabase
      .from("measurements")
      .select("id, name, unit, aliases, contact_id, due_hours")
      .order("name"),
    supabase.from("profiles").select("id, name, role").order("name"),
  ]);

  if (measRes.error) throw measRes.error;
  if (profRes.error) throw profRes.error;

  return {
    measurements: (measRes.data ?? []) as Measurement[],
    profiles: (profRes.data ?? []) as Profile[],
  };
}
