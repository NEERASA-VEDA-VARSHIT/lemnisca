"use client";

import { useState } from "react";
import { ArrowRight, Bot, ChevronDown, ChevronUp } from "lucide-react";
import { isSummaryOutdated } from "@/lib/ai/prompts/summary";
import type { SummaryRow } from "@/lib/db/types";
import { stripUuidsFromText } from "@/lib/domain/text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export function CompactAiOverview({
  latestSummary,
  onViewEvidence,
}: {
  latestSummary: SummaryRow | null;
  onViewEvidence: () => void;
}) {
  const [expanded, setExpanded] = useState(false);

  if (!latestSummary) {
    return null;
  }

  const outdated = isSummaryOutdated(latestSummary);
  const summaryText = stripUuidsFromText(
    latestSummary.sentences?.headline ??
      latestSummary.sentences?.executive_summary ??
      ""
  );

  return (
    <section
      aria-label="Compact AI overview"
      className="rounded-lg border border-dashed border-border bg-elevated/35 px-3.5 py-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Bot className="h-4 w-4 shrink-0 text-muted-foreground" />
          <Badge variant="neutral">AI draft</Badge>
          {outdated ? <Badge variant="warning">Outdated</Badge> : null}
          {!expanded && summaryText ? (
            <span className="hidden truncate text-xs text-muted-foreground md:inline md:max-w-md lg:max-w-xl">
              {summaryText}
            </span>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
            className="h-7 px-2 text-xs"
          >
            {expanded ? (
              <>
                <ChevronUp className="h-3.5 w-3.5" />
                <span>Collapse</span>
              </>
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5" />
                <span>Read summary</span>
              </>
            )}
          </Button>
          <button
            type="button"
            onClick={onViewEvidence}
            className="inline-flex items-center gap-1 rounded px-1.5 py-1 text-xs font-medium text-primary transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span>View evidence</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {expanded && summaryText ? (
        <p className="mt-2 line-clamp-3 border-t border-border/60 pt-2 text-xs leading-relaxed text-foreground">
          {summaryText}
        </p>
      ) : null}
    </section>
  );
}
