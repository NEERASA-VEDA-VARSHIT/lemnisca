import type { CSSProperties } from "react";
import type { CellStatus } from "@/lib/domain/status";

const STATUS_STYLE: Record<
  CellStatus,
  { label: string; style?: CSSProperties; className?: string }
> = {
  done: {
    label: "Done",
    style: {
      backgroundColor: "var(--status-done-bg)",
      color: "var(--status-done-fg)",
      borderColor: "var(--status-done-border)",
    },
  },
  pending: {
    label: "Pending",
    style: {
      backgroundColor: "var(--status-pending-bg)",
      color: "var(--status-pending-fg)",
      borderColor: "var(--status-pending-border)",
    },
  },
  missing: {
    label: "Missing",
    className: "font-semibold",
    style: {
      backgroundColor: "var(--status-missing-bg)",
      color: "var(--status-missing-fg)",
      borderColor: "var(--status-missing-border)",
    },
  },
  flagged: {
    label: "Flagged",
    className: "font-semibold",
    style: {
      backgroundColor: "var(--status-flagged-bg)",
      color: "var(--status-flagged-fg)",
      borderColor: "var(--status-flagged-border)",
    },
  },
  not_needed: {
    label: "Not needed",
    style: {
      backgroundColor: "var(--status-neutral-bg)",
      color: "var(--status-neutral-fg)",
      borderColor: "var(--status-neutral-border)",
    },
  },
  blank: {
    label: "Blank",
    className: "border-transparent bg-transparent text-muted-foreground",
  },
};

export function StatusBadge({ status }: { status: CellStatus }) {
  const cfg = STATUS_STYLE[status];
  return (
    <span
      style={cfg.style}
      className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] leading-none ${cfg.className ?? ""}`}
    >
      {cfg.label}
    </span>
  );
}
