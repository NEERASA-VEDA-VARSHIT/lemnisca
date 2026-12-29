import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { normalizeWorkspaceView } from "@/lib/domain/workspace";

describe("Phase 7 Stage C experiment workspace invariants", () => {
  it("normalizes workspace view query params safely with overview fallback", () => {
    expect(normalizeWorkspaceView(undefined)).toBe("overview");
    expect(normalizeWorkspaceView(null)).toBe("overview");
    expect(normalizeWorkspaceView("unknown")).toBe("overview");
    for (const v of [
      "overview",
      "data",
      "files",
      "setup",
      "discussion",
      "audit",
    ] as const) {
      expect(normalizeWorkspaceView(v)).toBe(v);
    }
  });

  it("uses Stage A semantic tokens without hardcoded light-only classes or &nearr; entities", () => {
    const files = [
      "app/experiments/[id]/page.tsx",
      "app/experiments/[id]/loading.tsx",
      "components/experiments/experiment-workspace.tsx",
      "components/experiments/experiment-setup.tsx",
      "components/experiments/samples-panel.tsx",
      "components/sheet/experiment-overview.tsx",
      "components/sheet/experiment-sheet.tsx",
      "components/sheet/status-badge.tsx",
      "components/sheet/expectation-dialog.tsx",
      "components/sheet/experiment-comments.tsx",
      "components/sheet/audit-history.tsx",
      "components/chart/experiment-chart.tsx",
      "components/upload/upload-list.tsx",
    ];

    for (const rel of files) {
      const content = fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");
      expect(content).not.toMatch(/bg-(emerald|amber|red|orange|slate|blue|white)-50/);
    }

    const overview = fs.readFileSync(
      path.resolve(process.cwd(), "components/sheet/experiment-overview.tsx"),
      "utf8"
    );
    expect(overview).toContain("<ArrowUpRight");
    expect(overview).not.toContain("{ev.label} &nearr;");
    expect(overview).toContain("Authoritative");
    expect(overview).toContain("AI draft");
  });

  it("preserves sheet sticky sample column, theme-aware chart, and audit UUID traceability", () => {
    const sheet = fs.readFileSync(
      path.resolve(process.cwd(), "components/sheet/experiment-sheet.tsx"),
      "utf8"
    );
    expect(sheet).toContain("sticky left-0");
    expect(sheet).toContain("font-scientific");

    const chart = fs.readFileSync(
      path.resolve(process.cwd(), "components/chart/experiment-chart.tsx"),
      "utf8"
    );
    expect(chart).toContain("var(--chart-grid)");
    expect(chart).toContain("var(--chart-axis)");
    expect(chart).toContain("var(--chart-1)");
    expect(chart).toContain("connectNulls={false}");
    expect(chart).toContain("includeFlagged");

    const audit = fs.readFileSync(
      path.resolve(process.cwd(), "components/sheet/audit-history.tsx"),
      "utf8"
    );
    expect(audit).toContain("row.record_id");
    expect(audit).toContain("row.user_id");
    expect(audit).toContain("Previous (old)");
    expect(audit).toContain("New (new)");
  });
});
