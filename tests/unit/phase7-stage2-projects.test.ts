import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("Phase 7 Stage 2 projects & project detail invariants", () => {
  it("uses compact modal creation dialogs without hardcoded light-only colors", () => {
    const files = [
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
    expect(expBrowser).toContain("var(--status-pending-bg)");
    expect(expBrowser).toContain("tabular-nums");

    const createProj = fs.readFileSync(
      path.resolve(process.cwd(), "components/projects/create-project-form.tsx"),
      "utf8"
    );
    expect(createProj).toContain('role="dialog"');
    expect(createProj).toContain('e.key === "Escape"');
  });
});
