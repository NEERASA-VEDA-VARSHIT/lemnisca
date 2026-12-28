import { createSupabaseServerClient } from "./client";
import type {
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
  profiles: Profile[];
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
      profiles: [],
    };
  }

  const [projRes, sampRes, measRes, profRes] = await Promise.all([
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
    supabase.from("profiles").select("id, name, role").order("name"),
  ]);

  if (projRes.error) throw projRes.error;
  if (sampRes.error) throw sampRes.error;
  if (measRes.error) throw measRes.error;
  if (profRes.error) throw profRes.error;

  const samples = (sampRes.data ?? []) as Sample[];
  const sampleIds = samples.map((s) => s.id);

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

  return {
    experiment,
    project: projRes.data ?? null,
    samples,
    measurements: (measRes.data ?? []) as Measurement[],
    results,
    profiles: (profRes.data ?? []) as Profile[],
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
