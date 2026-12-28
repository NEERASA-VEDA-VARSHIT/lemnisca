"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ChevronRight,
  FlaskConical,
  FolderKanban,
  Menu,
  ShieldCheck,
  X,
} from "lucide-react";
import type { UserRole } from "@/lib/db/types";
import { cn } from "@/lib/utils";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { Badge } from "@/components/ui/badge";

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

export interface AppShellProps {
  userName: string;
  userRole: UserRole;
  activeNav: "projects" | "experiments" | "admin";
  breadcrumbs: BreadcrumbItem[];
  currentProject?: { id: string; name: string } | null;
  currentExperiment?: { id: string; code: string; name: string } | null;
  children: React.ReactNode;
}

function SidebarContent({
  userName,
  userRole,
  activeNav,
  currentProject,
  currentExperiment,
  onNavigate,
}: {
  userName: string;
  userRole: UserRole;
  activeNav: "projects" | "experiments" | "admin";
  currentProject?: { id: string; name: string } | null;
  currentExperiment?: { id: string; code: string; name: string } | null;
  onNavigate?: () => void;
}) {
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center gap-2.5 border-b px-4">
        <Link
          href="/projects"
          onClick={onNavigate}
          className="flex items-center gap-2.5 font-semibold tracking-tight text-foreground"
        >
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <FlaskConical className="h-4 w-4" />
          </span>
          <span className="text-base">Lemnisca</span>
        </Link>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Primary navigation">
        <Link
          href="/projects"
          onClick={onNavigate}
          className={cn(
            "flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors",
            activeNav === "projects" && !currentProject && !currentExperiment
              ? "bg-accent text-accent-foreground"
              : "text-muted-foreground hover:bg-muted hover:text-foreground"
          )}
        >
          <FolderKanban className="h-4 w-4 shrink-0" />
          <span>Projects</span>
        </Link>

        {currentProject ? (
          <div className="pt-3">
            <div className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Workspace
            </div>
            <Link
              href={`/projects/${currentProject.id}`}
              onClick={onNavigate}
              className={cn(
                "flex items-center gap-2 rounded-md px-3 py-1.5 text-sm transition-colors",
                activeNav === "projects" && !currentExperiment
                  ? "bg-accent font-medium text-accent-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
              title={currentProject.name}
            >
              <span className="truncate">{currentProject.name}</span>
            </Link>
          </div>
        ) : null}

        {currentExperiment ? (
          <div className="space-y-0.5 pl-2">
            <Link
              href={`/experiments/${currentExperiment.id}`}
              onClick={onNavigate}
              className={cn(
                "flex items-center gap-2 rounded-md px-3 py-1.5 text-sm transition-colors",
                activeNav === "experiments"
                  ? "bg-accent font-medium text-accent-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
              title={`${currentExperiment.code} — ${currentExperiment.name}`}
            >
              <span className="font-mono text-xs">{currentExperiment.code}</span>
              <span className="truncate">{currentExperiment.name}</span>
            </Link>
          </div>
        ) : null}

        {userRole === "admin" ? (
          <div className="pt-3">
            <div className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Administration
            </div>
            <Link
              href="/admin"
              onClick={onNavigate}
              className={cn(
                "flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                activeNav === "admin"
                  ? "bg-accent text-accent-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>Admin</span>
            </Link>
          </div>
        ) : null}
      </nav>

      <div className="space-y-3 border-t p-3">
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-foreground">
              {userName}
            </p>
          </div>
          <Badge variant="secondary" className="shrink-0 capitalize">
            {userRole}
          </Badge>
        </div>
        <SignOutButton className="w-full" />
      </div>
    </div>
  );
}

export function AppShell({
  userName,
  userRole,
  activeNav,
  breadcrumbs,
  currentProject,
  currentExperiment,
  children,
}: AppShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!mobileOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setMobileOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Desktop persistent sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-40 lg:flex lg:w-60 lg:flex-col lg:border-r lg:bg-card">
        <SidebarContent
          userName={userName}
          userRole={userRole}
          activeNav={activeNav}
          currentProject={currentProject}
          currentExperiment={currentExperiment}
        />
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-2xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="fixed inset-y-0 left-0 z-50 w-64 border-r bg-card shadow-lg">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
              className="absolute right-3 top-3 inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="h-4 w-4" />
            </button>
            <SidebarContent
              userName={userName}
              userRole={userRole}
              activeNav={activeNav}
              currentProject={currentProject}
              currentExperiment={currentExperiment}
              onNavigate={() => setMobileOpen(false)}
            />
          </aside>
        </div>
      ) : null}

      {/* Main workspace column */}
      <div className="flex min-h-screen flex-col lg:pl-60">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b bg-card/95 px-4 backdrop-blur-xs lg:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={mobileOpen}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border bg-background text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>

            <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-sm">
              {breadcrumbs.map((crumb, idx) => {
                const isLast = idx === breadcrumbs.length - 1;
                return (
                  <span key={`${crumb.label}-${idx}`} className="flex min-w-0 items-center gap-1.5">
                    {idx > 0 ? (
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    ) : null}
                    {crumb.href && !isLast ? (
                      <Link
                        href={crumb.href}
                        className="truncate text-muted-foreground transition-colors hover:text-foreground"
                      >
                        {crumb.label}
                      </Link>
                    ) : (
                      <span
                        className={cn(
                          "truncate",
                          isLast ? "font-medium text-foreground" : "text-muted-foreground"
                        )}
                      >
                        {crumb.label}
                      </span>
                    )}
                  </span>
                );
              })}
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            <ThemeToggle />
            <div className="hidden items-center gap-2 sm:flex lg:hidden">
              <span className="max-w-32 truncate text-xs font-medium text-foreground">
                {userName}
              </span>
              <Badge variant="secondary" className="capitalize">
                {userRole}
              </Badge>
              <SignOutButton />
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
          {children}
        </main>
      </div>
    </div>
  );
}
