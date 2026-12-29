export type ExperimentWorkspaceView =
  | "overview"
  | "data"
  | "files"
  | "setup"
  | "discussion"
  | "audit";

const VALID_VIEWS = new Set<ExperimentWorkspaceView>([
  "overview",
  "data",
  "files",
  "setup",
  "discussion",
  "audit",
]);

export function normalizeWorkspaceView(
  raw: string | null | undefined
): ExperimentWorkspaceView {
  if (raw && VALID_VIEWS.has(raw as ExperimentWorkspaceView)) {
    return raw as ExperimentWorkspaceView;
  }
  return "overview";
}
