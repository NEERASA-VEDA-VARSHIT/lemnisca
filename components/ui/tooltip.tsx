import * as React from "react";
import { cn } from "@/lib/utils";

export function Tooltip({
  content,
  side = "top",
  className,
  children,
}: {
  content: string;
  side?: "top" | "bottom";
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span className={cn("group/tooltip relative inline-flex", className)}>
      {children}
      <span
        role="tooltip"
        className={cn(
          "pointer-events-none absolute left-1/2 z-50 hidden -translate-x-1/2 whitespace-nowrap rounded-md border border-border bg-elevated px-2 py-1 text-[11px] font-medium text-foreground shadow-[var(--shadow-elevated)] group-hover/tooltip:block group-focus-within/tooltip:block",
          side === "bottom" ? "top-full mt-1.5" : "bottom-full mb-1.5"
        )}
      >
        {content}
      </span>
    </span>
  );
}
