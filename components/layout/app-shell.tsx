"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ChevronRight,
  FlaskConical,
  FolderKanban,
  LayoutDashboard,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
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
  activeNav: "dashboard" | "projects" | "experiments" | "admin";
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
  collapsed = false,
  onToggleCollapse,
  onNavigate,
}: {
  userName: string;
  userRole: UserRole;
  activeNav: "dashboard" | "projects" | "experiments" | "admin";
  currentProject?: { id: string; name: string } | null;
  currentExperiment?: { id: string; code: string; name: string } | null;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  onNavigate?: () => void;
}) {
  const isDashboardActive = activeNav === "dashboard";
  const isProjectsActive =
    activeNav === "projects" && !currentProject && !currentExperiment;
  const isProjectDetailActive = activeNav === "projects" && Boolean(currentProject) && !currentExperiment;
  const isExperimentActive = activeNav === "experiments";
  const isAdminActive = activeNav === "admin";

  return (
    <div className="flex h-full flex-col">
      <div
        className={cn(
          "flex h-14 items-center border-b border-border px-3",
          collapsed ? "justify-center" : "justify-between gap-2 px-4"
        )}
      >
        <Link
          href="/"
          onClick={onNavigate}
          className="flex min-w-0 items-center gap-2.5 font-semibold tracking-tight text-foreground"
          title="Lemnisca"
        >
          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <FlaskConical className="h-4 w-4" />
          </span>
          {!collapsed ? <span className="truncate text-base">Lemnisca</span> : null}
        </Link>

        {onToggleCollapse && !collapsed ? (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Collapse sidebar"
            title="Collapse sidebar"
            className="hidden h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-elevated hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:inline-flex"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      <nav
        className="flex-1 space-y-1 overflow-y-auto px-2.5 py-4"
        aria-label="Primary navigation"
      >
        {onToggleCollapse && collapsed ? (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Expand sidebar"
            title="Expand sidebar"
            className="mb-2 flex w-full items-center justify-center rounded-md py-2 text-muted-foreground transition-colors hover:bg-elevated hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        ) : null}

        <Link
          href="/"
          onClick={onNavigate}
          title="Dashboard"
          className={cn(
            "relative flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors",
            collapsed && "justify-center px-2",
            isDashboardActive
              ? "bg-elevated text-primary"
              : "text-muted-foreground hover:bg-elevated/60 hover:text-foreground"
          )}
        >
          {isDashboardActive ? (
            <span className="absolute inset-y-1.5 left-0 w-0.5 rounded-r bg-primary" />
          ) : null}
          <LayoutDashboard className="h-4 w-4 shrink-0" />
          {!collapsed ? <span>Dashboard</span> : null}
        </Link>

        <Link
          href="/projects"
          onClick={onNavigate}
          title="Projects"
          className={cn(
            "relative flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors",
            collapsed && "justify-center px-2",
            isProjectsActive
              ? "bg-elevated text-primary"
              : "text-muted-foreground hover:bg-elevated/60 hover:text-foreground"
          )}
        >
          {isProjectsActive ? (
            <span className="absolute inset-y-1.5 left-0 w-0.5 rounded-r bg-primary" />
          ) : null}
          <FolderKanban className="h-4 w-4 shrink-0" />
          {!collapsed ? <span>Projects</span> : null}
        </Link>

        {!collapsed && currentProject ? (
          <div className="pt-3">
            <div className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Workspace
            </div>
            <Link
              href={`/projects/${currentProject.id}`}
              onClick={onNavigate}
              className={cn(
                "relative flex items-center gap-2 rounded-md px-3 py-1.5 text-sm transition-colors",
                isProjectDetailActive
                  ? "bg-elevated font-medium text-primary"
                  : "text-muted-foreground hover:bg-elevated/60 hover:text-foreground"
              )}
              title={currentProject.name}
            >
              {isProjectDetailActive ? (
                <span className="absolute inset-y-1 left-0 w-0.5 rounded-r bg-primary" />
              ) : null}
              <span className="truncate">{currentProject.name}</span>
            </Link>
          </div>
        ) : null}

        {!collapsed && currentExperiment ? (
          <div className="space-y-0.5 pl-2">
            <Link
              href={`/experiments/${currentExperiment.id}`}
              onClick={onNavigate}
              className={cn(
                "relative flex items-center gap-2 rounded-md px-3 py-1.5 text-sm transition-colors",
                isExperimentActive
                  ? "bg-elevated font-medium text-primary"
                  : "text-muted-foreground hover:bg-elevated/60 hover:text-foreground"
              )}
              title={`${currentExperiment.code} — ${currentExperiment.name}`}
            >
              {isExperimentActive ? (
                <span className="absolute inset-y-1 left-0 w-0.5 rounded-r bg-primary" />
              ) : null}
              <span className="font-scientific text-xs">
                {currentExperiment.code}
              </span>
              <span className="truncate">{currentExperiment.name}</span>
            </Link>
          </div>
        ) : null}

        {userRole === "admin" ? (
          <div className="pt-3">
            {!collapsed ? (
              <div className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Administration
              </div>
            ) : null}
            <Link
              href="/admin"
              onClick={onNavigate}
              title="Admin"
              className={cn(
                "relative flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                collapsed && "justify-center px-2",
                isAdminActive
                  ? "bg-elevated text-primary"
                  : "text-muted-foreground hover:bg-elevated/60 hover:text-foreground"
              )}
            >
              {isAdminActive ? (
                <span className="absolute inset-y-1.5 left-0 w-0.5 rounded-r bg-primary" />
              ) : null}
              <ShieldCheck className="h-4 w-4 shrink-0" />
              {!collapsed ? <span>Admin</span> : null}
            </Link>
          </div>
        ) : null}
      </nav>

      {!collapsed ? (
        <div className="space-y-2.5 border-t border-border p-3">
          <div className="flex items-center justify-between gap-2 px-1">
            <p className="truncate text-sm font-medium text-foreground">
              {userName}
            </p>
            <Badge variant="neutral" className="shrink-0 capitalize">
              {userRole}
            </Badge>
          </div>
          <SignOutButton className="w-full" />
        </div>
      ) : null}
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
  const [collapsed, setCollapsed] = useState(false);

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
      {/* Desktop persistent / collapsible sidebar */}
      <aside
        className={cn(
          "hidden transition-[width] duration-150 lg:fixed lg:inset-y-0 lg:left-0 lg:z-40 lg:flex lg:flex-col lg:border-r lg:border-border lg:bg-card",
          collapsed ? "lg:w-16" : "lg:w-60"
        )}
      >
        <SidebarContent
          userName={userName}
          userRole={userRole}
          activeNav={activeNav}
          currentProject={currentProject}
          currentExperiment={currentExperiment}
          collapsed={collapsed}
          onToggleCollapse={() => setCollapsed((c) => !c)}
        />
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen ? (
        <div
          className="fixed inset-0 z-50 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-2xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="fixed inset-y-0 left-0 z-50 w-64 border-r border-border bg-card shadow-[var(--shadow-elevated)]">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
              className="absolute right-3 top-3 inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-elevated hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
      <div
        className={cn(
          "flex min-h-screen flex-col transition-[padding-left] duration-150",
          collapsed ? "lg:pl-16" : "lg:pl-60"
        )}
      >
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-border bg-card/95 px-4 backdrop-blur-xs lg:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={mobileOpen}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-background text-foreground hover:bg-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>

            <nav
              aria-label="Breadcrumb"
              className="flex min-w-0 items-center gap-1.5 text-sm"
            >
              {breadcrumbs.map((crumb, idx) => {
                const isLast = idx === breadcrumbs.length - 1;
                return (
                  <span
                    key={`${crumb.label}-${idx}`}
                    className="flex min-w-0 items-center gap-1.5"
                  >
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
                          isLast
                            ? "font-medium text-foreground"
                            : "text-muted-foreground"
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
              <Badge variant="neutral" className="capitalize">
                {userRole}
              </Badge>
              <SignOutButton />
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[var(--content-max-width)] flex-1 px-4 py-6 sm:px-6">
          {children}
        </main>
      </div>
    </div>
  );
}
