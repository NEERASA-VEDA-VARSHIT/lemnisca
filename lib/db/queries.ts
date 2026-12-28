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
      profiles: [],
      auditLogs: [],
    };
  }

  const [projRes, sampRes, measRes, expctRes, profRes, auditRes] =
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
  if (profRes.error) throw profRes.error;
  if (auditRes.error) throw auditRes.error;

  const samples = (sampRes.data ?? []) as Sample[];
  const expectations = (expctRes.data ?? []) as ExpectationRow[];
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
    profiles: (profRes.data ?? []) as Profile[],
    auditLogs,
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
