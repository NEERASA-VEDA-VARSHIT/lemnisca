import type { CellStatus } from "@/lib/domain/status";

const STATUS_STYLE: Record<CellStatus, { label: string; className: string }> = {
  done: {
    label: "Done",
    className: "border-emerald-200 bg-emerald-50 text-emerald-800",
  },
  pending: {
    label: "Pending",
    className: "border-amber-200 bg-amber-50 text-amber-800",
  },
  missing: {
    label: "Missing",
    className: "border-red-300 bg-red-50 text-red-800 font-semibold",
  },
  flagged: {
    label: "Flagged",
    className: "border-orange-300 bg-orange-50 text-orange-800 font-semibold",
  },
  not_needed: {
    label: "Not needed",
    className: "border-slate-200 bg-slate-100 text-slate-600",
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
      className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] leading-none ${cfg.className}`}
    >
      {cfg.label}
    </span>
  );
}
