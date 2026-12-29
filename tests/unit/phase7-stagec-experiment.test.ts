import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { normalizeWorkspaceView } from "@/lib/domain/workspace";

describe("Phase 7 Stage C & Part 3 experiment workspace invariants", () => {
  it("normalizes workspace view query params with data default and configure consolidation", () => {
    expect(normalizeWorkspaceView(undefined)).toBe("data");
    expect(normalizeWorkspaceView(null)).toBe("data");
    expect(normalizeWorkspaceView("unknown")).toBe("data");
    expect(normalizeWorkspaceView("setup")).toBe("configure");
    expect(normalizeWorkspaceView("audit")).toBe("configure");
    for (const v of [
      "data",
      "overview",
      "files",
      "discussion",
      "configure",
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
      "components/sheet/compact-ai-overview.tsx",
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
    expect(overview).toContain("Needs attention");
    expect(overview).toContain("Nothing needs attention");
    expect(overview).toContain("No AI draft generated yet");
    expect(overview).not.toContain("Data sheet summary");
    expect(overview).not.toContain("Recent audit activity");
    expect(overview).toContain("sanitizeDisplayText");

    const compactAi = fs.readFileSync(
      path.resolve(process.cwd(), "components/sheet/compact-ai-overview.tsx"),
      "utf8"
    );
    expect(compactAi).toContain("AI draft");
    expect(compactAi).toContain("Outdated");
    expect(compactAi).toContain("line-clamp-3");
    expect(compactAi).toContain("View evidence");
    expect(compactAi).not.toContain("generateExperimentSummary");
    expect(compactAi).not.toContain("@/lib/ai/summary");
  });

  it("implements sticky header+sample, icon source link, hover/focus/touch Flag, and plain-language history", () => {
    const workspace = fs.readFileSync(
      path.resolve(process.cwd(), "components/experiments/experiment-workspace.tsx"),
      "utf8"
    );
    expect(workspace).toContain("Configure");
    expect(workspace).toContain("<CompactAiOverview");
    expect(workspace).toContain("<ExperimentSetup");
    expect(workspace).toContain("<AuditHistory");

    const sheet = fs.readFileSync(
      path.resolve(process.cwd(), "components/sheet/experiment-sheet.tsx"),
      "utf8"
    );
    expect(sheet).toContain("sticky top-0");
    expect(sheet).toContain("sticky left-0");
    expect(sheet).toContain("font-scientific");
    expect(sheet).toContain("<Tooltip content={sourceLabel}");
    expect(sheet).toContain("aria-label={sourceLabel}");
    expect(sheet).toContain("<FileText");
    expect(sheet).not.toContain("#{primary.id.slice(0, 6)}");
    expect(sheet).toContain("Dilution {primary.dilution}");
    expect(sheet).toContain('role="menu"');
    expect(sheet).toContain('role="menuitem"');
    expect(sheet).toContain("group-hover/row:opacity-100");
    expect(sheet).toContain("Change contact");
    expect(sheet).toContain("Not needed");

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
    expect(audit).toContain("formatActivityEvent");
    expect(audit).toContain("PAGE_SIZE = 10");
    expect(audit).toContain("groupedByDay");
    expect(audit).not.toContain("row.record_id");
    expect(audit).not.toContain("Previous (old)");
  });
});
