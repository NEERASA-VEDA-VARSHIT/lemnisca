import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("Phase 7 Stage B dashboard, projects & project detail invariants", () => {
  it("uses shared Stage A Dialog, EmptyState, PageHeader, and semantic tokens without hardcoded light-only colors", () => {
    const files = [
      "app/page.tsx",
      "components/dashboard/workspace-dashboard.tsx",
      "components/projects/create-project-form.tsx",
      "components/projects/create-experiment-form.tsx",
      "components/projects/projects-browser.tsx",
      "components/projects/experiments-browser.tsx",
      "app/projects/page.tsx",
      "app/projects/[id]/page.tsx",
    ];

    for (const rel of files) {
      const content = fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");
      expect(content).not.toMatch(/bg-(emerald|amber|red|orange|slate|blue|white)-50/);
      expect(content).not.toContain("Auto (E002...)");
    }

    const expBrowser = fs.readFileSync(
      path.resolve(process.cwd(), "components/projects/experiments-browser.tsx"),
      "utf8"
    );
    expect(expBrowser).toContain("font-scientific");
    expect(expBrowser).toContain('variant="warning"');
    expect(expBrowser).toContain("<Table>");

    const projBrowser = fs.readFileSync(
      path.resolve(process.cwd(), "components/projects/projects-browser.tsx"),
      "utf8"
    );
    expect(projBrowser).toContain("Filter by creator");
    expect(projBrowser).toContain("Sort projects");

    const createProj = fs.readFileSync(
      path.resolve(process.cwd(), "components/projects/create-project-form.tsx"),
      "utf8"
    );
    expect(createProj).toContain("<Dialog");

    const uiDialog = fs.readFileSync(
      path.resolve(process.cwd(), "components/ui/dialog.tsx"),
      "utf8"
    );
    expect(uiDialog).toContain('role="dialog"');
    expect(uiDialog).toContain('e.key === "Escape"');

    const dashboard = fs.readFileSync(
      path.resolve(process.cwd(), "components/dashboard/workspace-dashboard.tsx"),
      "utf8"
    );
    expect(dashboard).toContain("Pending file reviews");
    expect(dashboard).toContain("Flagged results");
    expect(dashboard).toContain("Recent experiments");
    expect(dashboard).toContain("Attention required");
    expect(dashboard).toContain("Recent activity");
  });
});
