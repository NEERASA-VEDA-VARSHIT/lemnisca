"use client";

import { useEffect, useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { cn } from "@/lib/utils";

const OPTIONS = [
  { value: "light", label: "Light", Icon: Sun },
  { value: "dark", label: "Dark", Icon: Moon },
  { value: "system", label: "System", Icon: Monitor },
] as const;

export function ThemeToggle({ className }: { className?: string }) {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Fixed-size placeholder pre-mount prevents layout shift and hydration mismatch
  if (!mounted) {
    return (
      <div
        className={cn(
          "inline-flex h-8 items-center rounded-md border bg-card p-0.5",
          className
        )}
        aria-label="Theme selector"
      >
        {OPTIONS.map(({ value, label, Icon }) => (
          <span
            key={value}
            className="inline-flex h-7 w-7 items-center justify-center rounded-sm text-muted-foreground"
            title={label}
          >
            <Icon className="h-3.5 w-3.5" />
          </span>
        ))}
      </div>
    );
  }

  return (
    <div
      role="group"
      aria-label="Theme selector"
      className={cn(
        "inline-flex h-8 items-center rounded-md border bg-card p-0.5 shadow-2xs",
        className
      )}
    >
      {OPTIONS.map(({ value, label, Icon }) => {
        const active = theme === value;
        return (
          <button
            key={value}
            type="button"
            onClick={() => setTheme(value)}
            aria-label={`${label} theme`}
            aria-pressed={active}
            title={`${label} theme`}
            className={cn(
              "inline-flex h-7 w-7 items-center justify-center rounded-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              active
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
          >
            <Icon className="h-3.5 w-3.5" />
          </button>
        );
      })}
    </div>
  );
}
