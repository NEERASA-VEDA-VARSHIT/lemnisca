import * as React from "react";
import { cn } from "@/lib/utils";

export function Tooltip({
  content,
  className,
  children,
}: {
  content: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span className={cn("group/tooltip relative inline-flex", className)}>
      {children}
      <span
        role="tooltip"
        className="pointer-events-none absolute bottom-full left-1/2 z-50 mb-1.5 hidden -translate-x-1/2 whitespace-nowrap rounded-md border border-border bg-elevated px-2 py-1 text-[11px] font-medium text-foreground shadow-[var(--shadow-elevated)] group-hover/tooltip:block group-focus-within/tooltip:block"
      >
        {content}
      </span>
    </span>
  );
}
