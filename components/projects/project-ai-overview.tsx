"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Bot, ChevronDown, ChevronUp } from "lucide-react";
import type { ProjectExperimentOverviewRow } from "@/lib/ai/facts";
import { stripUuidsFromText } from "@/lib/domain/text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";

export function ProjectAiOverview({
  projectOverviews,
}: {
  projectOverviews: ProjectExperimentOverviewRow[];
}) {
  const [expanded, setExpanded] = useState(true);
  const hasAnyOutdated = projectOverviews.some((row) => row.outdated);

  return (
    <Card className="border-dashed bg-elevated/30">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Bot className="h-4 w-4 text-muted-foreground" />
            <CardTitle>AI project overview</CardTitle>
            <Badge variant="neutral">Computed</Badge>
            {hasAnyOutdated ? (
              <Badge variant="warning">Outdated</Badge>
            ) : null}
          </div>
          <CardDescription>
            One line per experiment with headline, gap count, and outdated status. Built in code without extra AI calls.
          </CardDescription>
        </div>

        <Button
          type="button"
          size="sm"
          variant="ghost"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? (
            <>
              <ChevronUp className="h-4 w-4" />
              <span>Collapse</span>
            </>
          ) : (
            <>
              <ChevronDown className="h-4 w-4" />
              <span>Expand</span>
            </>
          )}
        </Button>
      </CardHeader>

      {expanded ? (
        <CardContent>
          {projectOverviews.length === 0 ? (
            <EmptyState
              icon={<Bot className="h-5 w-5" />}
              title="No experiments yet"
              description="Add an experiment to see per-run headlines, gap counts, and overview status."
            />
          ) : (
            <div className="divide-y divide-border rounded-md border border-border bg-card">
              {projectOverviews.map((row) => (
                <div
                  key={row.experimentId}
                  className="flex flex-col gap-2 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <Badge
                      variant="outline"
                      className="font-scientific shrink-0"
                    >
                      {row.code}
                    </Badge>
                    <p className="min-w-0 truncate text-xs leading-relaxed text-foreground">
                      <span className="font-semibold">{row.name}:</span>{" "}
                      <span className="text-muted-foreground">
                        {stripUuidsFromText(row.headline)}
                      </span>
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Badge
                      variant={row.gapCount > 0 ? "warning" : "neutral"}
                      className="font-scientific"
                    >
                      {row.gapCount} gap{row.gapCount === 1 ? "" : "s"}
                    </Badge>
                    {row.flaggedCount > 0 ? (
                      <Badge variant="danger" className="font-scientific">
                        {row.flaggedCount} flagged
                      </Badge>
                    ) : null}
                    {row.outdated ? (
                      <Badge variant="warning">Outdated</Badge>
                    ) : row.hasSavedSummary ? (
                      <Badge variant="neutral">AI draft</Badge>
                    ) : (
                      <Badge variant="neutral">Facts only</Badge>
                    )}
                    <Link
                      href={row.href}
                      className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                    >
                      <span>View evidence</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      ) : null}
    </Card>
  );
}
