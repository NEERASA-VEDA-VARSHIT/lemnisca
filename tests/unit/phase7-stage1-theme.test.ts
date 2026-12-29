import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("Phase 7 Stage A design system tokens, typography, and AppShell invariants", () => {
  it("defines exact dark-first & light palettes, semantic status tokens, and chart tokens in globals.css", () => {
    const css = fs.readFileSync(
      path.resolve(process.cwd(), "app/globals.css"),
      "utf8"
    );
    expect(css).toContain("@custom-variant dark (&:where(.dark, .dark *));");
    expect(css).toContain("--background: #090d12;");
    expect(css).toContain("--card: #111821;");
    expect(css).toContain("--elevated: #18232e;");
    expect(css).toContain("--border: #263442;");
    expect(css).toContain("--primary: #2dd4bf;");
    expect(css).toContain("--background: #f8fafc;");
    expect(css).toContain("--primary: #0f766e;");
    expect(css).toContain("color-scheme: light;");
    expect(css).toContain("color-scheme: dark;");
    expect(css).toContain("--status-done-bg");
    expect(css).toContain("--chart-grid");
    expect(css).toContain(".font-scientific");
  });

  it("configures Inter, JetBrains_Mono, suppressHydrationWarning, Lemnisca metadata, and ThemeProvider", () => {
    const layout = fs.readFileSync(
      path.resolve(process.cwd(), "app/layout.tsx"),
      "utf8"
    );
    expect(layout).toContain('title: "Lemnisca"');
    expect(layout).toContain("suppressHydrationWarning");
    expect(layout).toContain("Inter(");
    expect(layout).toContain("JetBrains_Mono(");
    expect(layout).toContain("<ThemeProvider>");
  });

  it("configures next-themes with system preference and class attribute without FOUC", () => {
    const provider = fs.readFileSync(
      path.resolve(process.cwd(), "components/theme/theme-provider.tsx"),
      "utf8"
    );
    expect(provider).toContain('attribute="class"');
    expect(provider).toContain('defaultTheme="system"');
    expect(provider).toContain("enableSystem");

    const toggle = fs.readFileSync(
      path.resolve(process.cwd(), "components/theme/theme-toggle.tsx"),
      "utf8"
    );
    expect(toggle).toContain("setMounted(true)");
    expect(toggle).toContain("aria-pressed");
  });

  it("gates Admin navigation in AppShell by userRole and includes collapsible sidebar + mobile drawer", () => {
    const shell = fs.readFileSync(
      path.resolve(process.cwd(), "components/layout/app-shell.tsx"),
      "utf8"
    );
    expect(shell).toContain('userRole === "admin"');
    expect(shell).toContain('aria-label="Open navigation menu"');
    expect(shell).toContain('aria-label="Collapse sidebar"');
    expect(shell).toContain('e.key === "Escape"');
    expect(shell).toContain("<ThemeToggle />");
  });

  it("provides standardized reusable UI primitives without duplicate files", () => {
    const expected = [
      "components/ui/badge.tsx",
      "components/ui/button.tsx",
      "components/ui/card.tsx",
      "components/ui/dialog.tsx",
      "components/ui/empty-state.tsx",
      "components/ui/input.tsx",
      "components/ui/label.tsx",
      "components/ui/page-header.tsx",
      "components/ui/section-header.tsx",
      "components/ui/select.tsx",
      "components/ui/skeleton.tsx",
      "components/ui/table.tsx",
      "components/ui/textarea.tsx",
      "components/ui/tooltip.tsx",
    ];
    for (const rel of expected) {
      expect(fs.existsSync(path.resolve(process.cwd(), rel))).toBe(true);
    }
  });
});
