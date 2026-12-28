import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("Phase 7 Stage 1 theme tokens, layout, and AppShell invariants", () => {
  it("defines Tailwind v4 class-based dark mode and semantic/chart tokens in globals.css", () => {
    const css = fs.readFileSync(
      path.resolve(process.cwd(), "app/globals.css"),
      "utf8"
    );
    expect(css).toContain("@custom-variant dark (&:where(.dark, .dark *));");
    expect(css).toContain(":root");
    expect(css).toContain(".dark");
    expect(css).toContain("color-scheme: light;");
    expect(css).toContain("color-scheme: dark;");
    expect(css).toContain("--status-done-bg");
    expect(css).toContain("--chart-grid");
  });

  it("configures suppressHydrationWarning, Lemnisca metadata, and ThemeProvider in app/layout.tsx", () => {
    const layout = fs.readFileSync(
      path.resolve(process.cwd(), "app/layout.tsx"),
      "utf8"
    );
    expect(layout).toContain('title: "Lemnisca"');
    expect(layout).toContain("suppressHydrationWarning");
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

  it("gates Admin navigation in AppShell by userRole and includes mobile drawer + Escape close", () => {
    const shell = fs.readFileSync(
      path.resolve(process.cwd(), "components/layout/app-shell.tsx"),
      "utf8"
    );
    expect(shell).toContain('userRole === "admin"');
    expect(shell).toContain('aria-label="Open navigation menu"');
    expect(shell).toContain('e.key === "Escape"');
    expect(shell).toContain("<ThemeToggle />");
  });
});
