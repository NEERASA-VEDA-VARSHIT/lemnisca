export type ExperimentWorkspaceView =
  | "data"
  | "overview"
  | "files"
  | "discussion"
  | "configure";

const VALID_VIEWS = new Set<ExperimentWorkspaceView>([
  "data",
  "overview",
  "files",
  "discussion",
  "configure",
]);

export function normalizeWorkspaceView(
  raw: string | null | undefined
): ExperimentWorkspaceView {
  if (raw === "setup" || raw === "audit") {
    return "configure";
  }
  if (raw && VALID_VIEWS.has(raw as ExperimentWorkspaceView)) {
    return raw as ExperimentWorkspaceView;
  }
  return "data";
}
