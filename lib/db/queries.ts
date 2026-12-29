import { isAiEnabled } from "@/lib/ai/client";
import {
  formatActivityEvent,
  type FormattedActivity,
} from "@/lib/domain/activity";
import { getExtension } from "@/lib/storage/storage";
import { supabaseStorage } from "@/lib/storage/supabase";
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
  SummaryRow,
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

export interface ProjectSummary {
  experimentCount: number;
  sampleCount: number;
  pendingReviewCount: number;
  latestActivityAt: string;
}

export async function listProjectsWithCounts(): Promise<{
  projects: Project[];
  profiles: Profile[];
  experimentCountByProject: Record<string, number>;
  projectSummaryById: Record<string, ProjectSummary>;
  profileNameById: Record<string, string>;
}> {
  const supabase = await createSupabaseServerClient();
  const [projRes, expRes, sampRes, upRes, profRes] = await Promise.all([
    supabase
      .from("projects")
      .select("id, name, description, created_by, created_at")
      .order("created_at", { ascending: false }),
    supabase
      .from("experiments")
      .select("id, project_id, created_at"),
    supabase.from("samples").select("id, experiment_id"),
    supabase
      .from("uploads")
      .select("id, experiment_id, state, created_at"),
    supabase.from("profiles").select("id, name, role").order("name"),
  ]);

  if (projRes.error) throw projRes.error;
  if (expRes.error) throw expRes.error;
  if (sampRes.error) throw sampRes.error;
  if (upRes.error) throw upRes.error;
  if (profRes.error) throw profRes.error;

  const projects = (projRes.data ?? []) as Project[];
  const experimentProjectMap = new Map<string, string>();
  const experimentCountByProject: Record<string, number> = {};
  const projectSummaryById: Record<string, ProjectSummary> = {};

  for (const p of projects) {
    experimentCountByProject[p.id] = 0;
    projectSummaryById[p.id] = {
      experimentCount: 0,
      sampleCount: 0,
      pendingReviewCount: 0,
      latestActivityAt: p.created_at,
    };
  }

  for (const e of expRes.data ?? []) {
    experimentProjectMap.set(e.id, e.project_id);
    experimentCountByProject[e.project_id] =
      (experimentCountByProject[e.project_id] ?? 0) + 1;
    const summary = projectSummaryById[e.project_id];
    if (summary) {
      summary.experimentCount += 1;
      if (e.created_at && e.created_at > summary.latestActivityAt) {
        summary.latestActivityAt = e.created_at;
      }
    }
  }

  for (const s of sampRes.data ?? []) {
    const projectId = experimentProjectMap.get(s.experiment_id);
    if (!projectId) continue;
    const summary = projectSummaryById[projectId];
    if (summary) {
      summary.sampleCount += 1;
    }
  }

  for (const u of upRes.data ?? []) {
    const projectId = experimentProjectMap.get(u.experiment_id);
    if (!projectId) continue;
    const summary = projectSummaryById[projectId];
    if (summary) {
      if (
        u.state === "needs_review" ||
        u.state === "failed" ||
        u.state === "unsorted"
      ) {
        summary.pendingReviewCount += 1;
      }
      if (u.created_at && u.created_at > summary.latestActivityAt) {
        summary.latestActivityAt = u.created_at;
      }
    }
  }

  const profileNameById: Record<string, string> = {};
  for (const p of profRes.data ?? []) {
    profileNameById[p.id] = p.name;
  }

  return {
    projects,
    profiles: (profRes.data ?? []) as Profile[],
    experimentCountByProject,
    projectSummaryById,
    profileNameById,
  };
}

export interface DashboardExperimentItem {
  id: string;
  code: string;
  name: string;
  projectId: string;
  projectName: string;
  ownerName: string;
  createdAt: string;
  latestActivityAt: string;
  sampleCount: number;
  uploadCount: number;
  pendingReviewCount: number;
}

export interface DashboardAttentionUpload {
  id: string;
  filename: string;
  state: UploadRow["state"];
  error: string | null;
  createdAt: string;
  experimentId: string;
  experimentCode: string;
  experimentName: string;
}

export interface DashboardFlaggedResult {
  id: string;
  experimentId: string;
  experimentCode: string;
  sampleLabel: string;
  measurementName: string;
  valueDisplay: string;
  createdAt: string;
}

export type DashboardActivityItem = FormattedActivity;

export interface DashboardData {
  metrics: {
    projectCount: number;
    experimentCount: number;
    sampleCount: number;
    pendingUploadCount: number;
    experimentsNeedingReviewCount: number;
    flaggedResultCount: number;
  };
  recentExperiments: DashboardExperimentItem[];
  attentionUploads: DashboardAttentionUpload[];
  flaggedResults: DashboardFlaggedResult[];
  recentActivity: DashboardActivityItem[];
}

export async function getDashboardData(): Promise<DashboardData> {
  const supabase = await createSupabaseServerClient();

  const [projRes, expRes, sampRes, measRes, upRes, flaggedRes, profRes, auditRes] =
    await Promise.all([
      supabase
        .from("projects")
        .select("id, name, created_at")
        .order("created_at", { ascending: false }),
      supabase
        .from("experiments")
        .select("id, project_id, code, name, owner_id, created_at")
        .order("created_at", { ascending: false }),
      supabase.from("samples").select("id, experiment_id, label"),
      supabase.from("measurements").select("id, name, unit"),
      supabase
        .from("uploads")
        .select("id, experiment_id, filename, state, error, created_at")
        .order("created_at", { ascending: false }),
      supabase
        .from("results")
        .select(
          "id, sample_id, measurement_id, value, value_text, unit, flagged, created_at"
        )
        .eq("flagged", true)
        .order("created_at", { ascending: false })
        .limit(12),
      supabase.from("profiles").select("id, name"),
      supabase
        .from("audit_log")
        .select("id, table_name, record_id, old, new, user_id, at")
        .order("at", { ascending: false })
        .limit(5),
    ]);

  if (projRes.error) throw projRes.error;
  if (expRes.error) throw expRes.error;
  if (sampRes.error) throw sampRes.error;
  if (measRes.error) throw measRes.error;
  if (upRes.error) throw upRes.error;
  if (flaggedRes.error) throw flaggedRes.error;
  if (profRes.error) throw profRes.error;
  if (auditRes.error) throw auditRes.error;

  const projects = projRes.data ?? [];
  const experiments = expRes.data ?? [];
  const samples = sampRes.data ?? [];
  const measurements = measRes.data ?? [];
  const uploads = upRes.data ?? [];
  const flaggedRows = flaggedRes.data ?? [];
  const profiles = profRes.data ?? [];
  const auditRows = (auditRes.data ?? []) as AuditLogRow[];

  const projectMap = new Map(projects.map((p) => [p.id, p]));
  const experimentMap = new Map(experiments.map((e) => [e.id, e]));
  const profileMap = new Map(profiles.map((p) => [p.id, p.name]));

  const sampleCountByExp = new Map<string, number>();
  for (const s of samples) {
    sampleCountByExp.set(
      s.experiment_id,
      (sampleCountByExp.get(s.experiment_id) ?? 0) + 1
    );
  }

  const uploadCountByExp = new Map<string, number>();
  const pendingCountByExp = new Map<string, number>();
  const latestActivityByExp = new Map<string, string>();
  const attentionUploads: DashboardAttentionUpload[] = [];

  for (const e of experiments) {
    latestActivityByExp.set(e.id, e.created_at);
  }

  for (const u of uploads) {
    uploadCountByExp.set(
      u.experiment_id,
      (uploadCountByExp.get(u.experiment_id) ?? 0) + 1
    );
    const currentLatest = latestActivityByExp.get(u.experiment_id);
    if (!currentLatest || (u.created_at && u.created_at > currentLatest)) {
      latestActivityByExp.set(u.experiment_id, u.created_at);
    }

    if (
      u.state === "needs_review" ||
      u.state === "failed" ||
      u.state === "unsorted"
    ) {
      pendingCountByExp.set(
        u.experiment_id,
        (pendingCountByExp.get(u.experiment_id) ?? 0) + 1
      );
      const exp = experimentMap.get(u.experiment_id);
      if (exp && attentionUploads.length < 10) {
        attentionUploads.push({
          id: u.id,
          filename: u.filename,
          state: u.state as UploadRow["state"],
          error: u.error,
          createdAt: u.created_at,
          experimentId: exp.id,
          experimentCode: exp.code,
          experimentName: exp.name,
        });
      }
    }
  }

  const recentExperiments: DashboardExperimentItem[] = [...experiments]
    .sort((a, b) => {
      const ta = latestActivityByExp.get(a.id) ?? a.created_at;
      const tb = latestActivityByExp.get(b.id) ?? b.created_at;
      return tb.localeCompare(ta);
    })
    .slice(0, 8)
    .map((exp) => ({
      id: exp.id,
      code: exp.code,
      name: exp.name,
      projectId: exp.project_id,
      projectName: projectMap.get(exp.project_id)?.name ?? "Project",
      ownerName: exp.owner_id
        ? profileMap.get(exp.owner_id) ?? "Assigned member"
        : "Unassigned",
      createdAt: exp.created_at,
      latestActivityAt: latestActivityByExp.get(exp.id) ?? exp.created_at,
      sampleCount: sampleCountByExp.get(exp.id) ?? 0,
      uploadCount: uploadCountByExp.get(exp.id) ?? 0,
      pendingReviewCount: pendingCountByExp.get(exp.id) ?? 0,
    }));

  const flaggedResults: DashboardFlaggedResult[] = [];
  if (flaggedRows.length > 0) {
    const flaggedSampleIds = Array.from(
      new Set(flaggedRows.map((r) => r.sample_id))
    );
    const flaggedMeasIds = Array.from(
      new Set(flaggedRows.map((r) => r.measurement_id))
    );
    const [flaggedSampRes, flaggedMeasRes] = await Promise.all([
      supabase
        .from("samples")
        .select("id, experiment_id, label")
        .in("id", flaggedSampleIds),
      supabase
        .from("measurements")
        .select("id, name")
        .in("id", flaggedMeasIds),
    ]);
    if (flaggedSampRes.error) throw flaggedSampRes.error;
    if (flaggedMeasRes.error) throw flaggedMeasRes.error;

    const sampleDetailMap = new Map(
      (flaggedSampRes.data ?? []).map((s) => [s.id, s])
    );
    const measNameMap = new Map(
      (flaggedMeasRes.data ?? []).map((m) => [m.id, m.name])
    );

    for (const r of flaggedRows) {
      const sample = sampleDetailMap.get(r.sample_id);
      const exp = sample ? experimentMap.get(sample.experiment_id) : undefined;
      if (!sample || !exp) continue;
      const numericText =
        r.value !== null && r.value !== undefined
          ? `${r.value}${r.unit ? ` ${r.unit}` : ""}`
          : null;
      flaggedResults.push({
        id: r.id,
        experimentId: exp.id,
        experimentCode: exp.code,
        sampleLabel: sample.label,
        measurementName: measNameMap.get(r.measurement_id) ?? "Measurement",
        valueDisplay: r.value_text ?? numericText ?? "Flagged",
        createdAt: r.created_at,
      });
    }
  }

  const commentResultIds = Array.from(
    new Set(
      auditRows
        .map((r) => (r.new ?? r.old)?.result_id)
        .filter((v): v is string => typeof v === "string")
    )
  );
  const auditCommentResults =
    commentResultIds.length > 0
      ? (
          await supabase
            .from("results")
            .select("id, sample_id, measurement_id")
            .in("id", commentResultIds)
        ).data ?? []
      : [];

  const recentActivity: DashboardActivityItem[] = auditRows
    .slice(0, 5)
    .map((row) =>
      formatActivityEvent(row, {
        profiles,
        projects,
        experiments,
        samples,
        measurements,
        uploads,
        results: auditCommentResults,
      })
    );

  const pendingUploadCount = uploads.filter(
    (u) =>
      u.state === "needs_review" ||
      u.state === "failed" ||
      u.state === "unsorted"
  ).length;

  return {
    metrics: {
      projectCount: projects.length,
      experimentCount: experiments.length,
      sampleCount: samples.length,
      pendingUploadCount,
      experimentsNeedingReviewCount: pendingCountByExp.size,
      flaggedResultCount: flaggedResults.length,
    },
    recentExperiments,
    attentionUploads,
    flaggedResults,
    recentActivity,
  };
}

export interface ExperimentStats {
  sampleCount: number;
  uploadCount: number;
  pendingReviewCount: number;
}

export async function getProjectDetail(projectId: string): Promise<{
  project: Project | null;
  experiments: Experiment[];
  profiles: Profile[];
  statsByExperiment: Record<string, ExperimentStats>;
  latestSummaryByExperiment: Record<string, SummaryRow>;
  aiEnabled: boolean;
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

  const experiments = (expRes.data ?? []) as Experiment[];
  const statsByExperiment: Record<string, ExperimentStats> = {};
  for (const exp of experiments) {
    statsByExperiment[exp.id] = {
      sampleCount: 0,
      uploadCount: 0,
      pendingReviewCount: 0,
    };
  }

  const latestSummaryByExperiment: Record<string, SummaryRow> = {};

  const expIds = experiments.map((e) => e.id);
  if (expIds.length > 0) {
    const [sampRes, upRes, sumRes] = await Promise.all([
      supabase.from("samples").select("id, experiment_id").in("experiment_id", expIds),
      supabase.from("uploads").select("id, experiment_id, state").in("experiment_id", expIds),
      supabase
        .from("summaries")
        .select("id, experiment_id, sentences, model, stale, created_at")
        .in("experiment_id", expIds)
        .order("created_at", { ascending: false }),
    ]);
    if (sampRes.error) throw sampRes.error;
    if (upRes.error) throw upRes.error;
    if (sumRes.error) throw sumRes.error;

    for (const s of sampRes.data ?? []) {
      const stat = statsByExperiment[s.experiment_id];
      if (stat) stat.sampleCount += 1;
    }
    for (const u of upRes.data ?? []) {
      const stat = statsByExperiment[u.experiment_id];
      if (stat) {
        stat.uploadCount += 1;
        if (u.state === "needs_review" || u.state === "failed" || u.state === "unsorted") {
          stat.pendingReviewCount += 1;
        }
      }
    }
    for (const sum of (sumRes.data ?? []) as SummaryRow[]) {
      if (!latestSummaryByExperiment[sum.experiment_id]) {
        latestSummaryByExperiment[sum.experiment_id] = sum;
      }
    }
  }

  return {
    project: projRes.data ?? null,
    experiments,
    profiles: (profRes.data ?? []) as Profile[],
    statsByExperiment,
    latestSummaryByExperiment,
    aiEnabled: isAiEnabled(),
  };
}

export async function getProjectAiContextData(projectId: string): Promise<{
  project: Project | null;
  experiments: Experiment[];
  samples: Sample[];
  measurements: Measurement[];
  results: ResultRow[];
  expectations: ExpectationRow[];
  uploads: UploadRow[];
  latestSummaryByExperiment: Record<string, SummaryRow>;
  profiles: Profile[];
}> {
  const supabase = await createSupabaseServerClient();

  const [projRes, expRes, measRes, profRes] = await Promise.all([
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
    supabase
      .from("measurements")
      .select("id, name, unit, aliases, contact_id, due_hours")
      .order("name"),
    supabase.from("profiles").select("id, name, role").order("name"),
  ]);

  if (projRes.error) throw projRes.error;
  if (expRes.error) throw expRes.error;
  if (measRes.error) throw measRes.error;
  if (profRes.error) throw profRes.error;

  const experiments = (expRes.data ?? []) as Experiment[];
  const expIds = experiments.map((e) => e.id);
  const latestSummaryByExperiment: Record<string, SummaryRow> = {};

  if (!projRes.data || expIds.length === 0) {
    return {
      project: projRes.data ?? null,
      experiments,
      samples: [],
      measurements: (measRes.data ?? []) as Measurement[],
      results: [],
      expectations: [],
      uploads: [],
      latestSummaryByExperiment,
      profiles: (profRes.data ?? []) as Profile[],
    };
  }

  const [sampRes, exptRes, upRes, sumRes] = await Promise.all([
    supabase
      .from("samples")
      .select("id, experiment_id, label, vessel, sampled_at, extra")
      .in("experiment_id", expIds)
      .order("sampled_at", { ascending: true, nullsFirst: false })
      .order("label", { ascending: true }),
    supabase
      .from("expectations")
      .select("id, experiment_id, sample_id, measurement_id, needed, contact_id")
      .in("experiment_id", expIds),
    supabase
      .from("uploads")
      .select(
        "id, experiment_id, path, filename, mime, sha256, size_bytes, uploader_id, state, error, created_at"
      )
      .in("experiment_id", expIds)
      .order("created_at", { ascending: false }),
    supabase
      .from("summaries")
      .select("id, experiment_id, sentences, model, stale, created_at")
      .in("experiment_id", expIds)
      .order("created_at", { ascending: false }),
  ]);

  if (sampRes.error) throw sampRes.error;
  if (exptRes.error) throw exptRes.error;
  if (upRes.error) throw upRes.error;
  if (sumRes.error) throw sumRes.error;

  const samples = (sampRes.data ?? []) as Sample[];
  const sampleIds = samples.map((s) => s.id);
  let results: ResultRow[] = [];
  if (sampleIds.length > 0) {
    const { data: resData, error: resErr } = await supabase
      .from("results")
      .select(
        "id, sample_id, measurement_id, raw_value, dilution, value, value_text, unit, upload_id, is_primary, flagged, extra, created_by, created_at"
      )
      .in("sample_id", sampleIds);
    if (resErr) throw resErr;
    results = (resData ?? []) as ResultRow[];
  }

  for (const sum of (sumRes.data ?? []) as SummaryRow[]) {
    if (!latestSummaryByExperiment[sum.experiment_id]) {
      latestSummaryByExperiment[sum.experiment_id] = sum;
    }
  }

  return {
    project: projRes.data,
    experiments,
    samples,
    measurements: (measRes.data ?? []) as Measurement[],
    results,
    expectations: (exptRes.data ?? []) as ExpectationRow[],
    uploads: (upRes.data ?? []) as UploadRow[],
    latestSummaryByExperiment,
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
  suggestionsByUploadId: Map<string, SuggestionRow>;
  comments: Array<{
    id: string;
    result_id: string | null;
    author_id: string | null;
    body: string;
    created_at: string;
  }>;
  latestSummary: SummaryRow | null;
  profiles: Profile[];
  auditLogs: AuditLogRow[];
  aiEnabled: boolean;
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
      suggestionsByUploadId: new Map(),
      comments: [],
      latestSummary: null,
      profiles: [],
      auditLogs: [],
      aiEnabled: isAiEnabled(),
    };
  }

  const [
    projRes,
    sampRes,
    measRes,
    expctRes,
    uploadRes,
    commentRes,
    sumRes,
    profRes,
    auditRes,
  ] = await Promise.all([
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
    supabase
      .from("comments")
      .select("id, result_id, author_id, body, created_at")
      .eq("experiment_id", experimentId)
      .order("created_at", { ascending: true }),
    supabase
      .from("summaries")
      .select("id, experiment_id, sentences, model, stale, created_at")
      .eq("experiment_id", experimentId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle<SummaryRow>(),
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
  if (commentRes.error) throw commentRes.error;
  if (sumRes.error) throw sumRes.error;
  if (profRes.error) throw profRes.error;
  if (auditRes.error) throw auditRes.error;

  const samples = (sampRes.data ?? []) as Sample[];
  const expectations = (expctRes.data ?? []) as ExpectationRow[];
  const uploads = (uploadRes.data ?? []) as UploadRow[];
  const sampleIds = samples.map((s) => s.id);
  const sampleIdSet = new Set(sampleIds);
  const uploadIds = uploads.map((u) => u.id);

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

  const suggestionsByUploadId = new Map<string, SuggestionRow>();
  if (uploadIds.length > 0) {
    const { data: sugData, error: sugErr } = await supabase
      .from("suggestions")
      .select("id, upload_id, payload, model, created_at")
      .in("upload_id", uploadIds)
      .order("created_at", { ascending: false });
    if (sugErr) throw sugErr;
    for (const s of (sugData ?? []) as SuggestionRow[]) {
      if (!suggestionsByUploadId.has(s.upload_id)) {
        suggestionsByUploadId.set(s.upload_id, s);
      }
    }
  }

  const comments = (commentRes.data ?? []) as Array<{
    id: string;
    result_id: string | null;
    author_id: string | null;
    body: string;
    created_at: string;
  }>;

  const relevantIds = new Set<string>([
    experiment.id,
    ...sampleIds,
    ...expectations.map((e) => e.id),
    ...uploadIds,
    ...results.map((r) => r.id),
    ...comments.map((c) => c.id),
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
    suggestionsByUploadId,
    comments,
    latestSummary: sumRes.data ?? null,
    profiles: (profRes.data ?? []) as Profile[],
    auditLogs,
    aiEnabled: isAiEnabled(),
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
  previewUrl: string | null;
  aiEnabled: boolean;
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
      previewUrl: null,
      aiEnabled: isAiEnabled(),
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

  const ext = getExtension(upload.filename);
  const canInlinePreview =
    upload.state !== "uploading" &&
    [".pdf", ".png", ".jpg", ".jpeg"].includes(ext);

  let previewUrl: string | null = null;
  if (canInlinePreview) {
    try {
      const admin = createSupabaseServerClient();
      void admin;
      const { createSupabaseAdminClient } = await import("./client");
      const storageAdmin = createSupabaseAdminClient();
      const { data } = await storageAdmin.storage
        .from("uploads")
        .createSignedUrl(upload.path, 300);
      previewUrl = data?.signedUrl ?? null;
    } catch {
      previewUrl = null;
    }
  }

  return {
    upload,
    experiment: expRes.data ?? null,
    samples: (sampRes.data ?? []) as Sample[],
    measurements: (measRes.data ?? []) as Measurement[],
    suggestion: sugRes.data ?? null,
    confirmedResults: (resRes.data ?? []) as ResultRow[],
    duplicateUploads: (dupRes.data ?? []) as UploadRow[],
    previewUrl,
    aiEnabled: isAiEnabled(),
  };
}

export async function listAdminData(): Promise<{
  measurements: Measurement[];
  profiles: Profile[];
  resultCountByMeasurement: Record<string, number>;
}> {
  const supabase = await createSupabaseServerClient();
  const [measRes, profRes, resCountRes] = await Promise.all([
    supabase
      .from("measurements")
      .select("id, name, unit, aliases, contact_id, due_hours")
      .order("name"),
    supabase.from("profiles").select("id, name, role").order("name"),
    supabase.from("results").select("measurement_id"),
  ]);

  if (measRes.error) throw measRes.error;
  if (profRes.error) throw profRes.error;
  if (resCountRes.error) throw resCountRes.error;

  const resultCountByMeasurement: Record<string, number> = {};
  for (const row of resCountRes.data ?? []) {
    resultCountByMeasurement[row.measurement_id] =
      (resultCountByMeasurement[row.measurement_id] ?? 0) + 1;
  }

  return {
    measurements: (measRes.data ?? []) as Measurement[],
    profiles: (profRes.data ?? []) as Profile[],
    resultCountByMeasurement,
  };
}
