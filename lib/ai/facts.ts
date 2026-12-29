import type {
  Experiment,
  ExpectationRow,
  Measurement,
  Profile,
  ResultRow,
  Sample,
  SummaryRow,
  UploadRow,
} from "@/lib/db/types";
import { buildSheet } from "@/lib/domain/sheet";
import { stripUuidsFromText } from "@/lib/domain/text";
import { formatIst } from "@/lib/domain/time";
import { isSummaryOutdated, OVERVIEW_PROMPT_VERSION } from "./prompts/summary";
import type {
  StoredOverviewBullet,
  StoredOverviewPayload,
  StoredOverviewStatement,
  VerifiedEvidenceLink,
} from "./schemas";

export type FactKind =
  | "vessel_trend"
  | "insufficient_trend"
  | "vessel_comparison"
  | "flagged_cell"
  | "missing_summary"
  | "unit_mismatch"
  | "unknown_time_note"
  | "upload_pending";

export interface ComputedFact {
  factId: string;
  kind: FactKind;
  text: string;
  allowedNumbers: number[];
  allowedEntityStrings: string[];
  evidence: VerifiedEvidenceLink[];
  citedRecordIds: string[];
}

export interface VesselMeasurementTrend {
  vessel: string;
  measurementId: string;
  measurementName: string;
  unit: string | null;
  firstSampleLabel: string;
  firstValue: number;
  firstSampledAtIso: string;
  latestSampleLabel: string;
  latestValue: number;
  latestSampledAtIso: string;
  change: number;
  spanHours: number;
  pointCount: number;
  excludedFlaggedCount: number;
  excludedUnknownTimeCount: number;
}

export interface VesselComparison {
  measurementId: string;
  measurementName: string;
  unit: string | null;
  sampledAtIso: string;
  entries: Array<{
    vessel: string;
    sampleLabel: string;
    value: number;
    resultId: string;
    sampleId: string;
  }>;
  minVessel: string;
  minValue: number;
  maxVessel: string;
  maxValue: number;
  difference: number;
  excludedFlaggedVessels: string[];
}

export interface MissingCellFactInfo {
  sampleId: string;
  sampleLabel: string;
  measurementId: string;
  measurementName: string;
  contactName: string | null;
  href: string;
}

export interface FlaggedCellFactInfo {
  resultId: string;
  sampleId: string;
  sampleLabel: string;
  vessel: string | null;
  measurementId: string;
  measurementName: string;
  valueDisplay: string;
  numericValue: number | null;
  unit: string | null;
  href: string;
  uploadId: string | null;
  uploadFilename: string | null;
}

export interface ExperimentFacts {
  experimentCode: string;
  experimentName: string;
  hasEnoughDataForTrend: boolean;
  facts: ComputedFact[];
  trends: VesselMeasurementTrend[];
  comparisons: VesselComparison[];
  missingCells: MissingCellFactInfo[];
  flaggedCells: FlaggedCellFactInfo[];
  counts: {
    samples: number;
    confirmedResults: number;
    uploads: number;
    missing: number;
    flagged: number;
    pending: number;
    pendingUploads: number;
  };
}

export interface ComputeFactsInput {
  experiment: Pick<Experiment, "id" | "code" | "name" | "owner_id">;
  samples: Sample[];
  measurements: Measurement[];
  results: ResultRow[];
  expectations: ExpectationRow[];
  uploads: UploadRow[];
  profiles: Profile[];
  now?: Date | string | number;
}

export function roundClean(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const rounded = Number(value.toPrecision(10));
  return Object.is(rounded, -0) ? 0 : rounded;
}

function formatSigned(value: number): string {
  const clean = roundClean(value);
  return clean >= 0 ? `+${clean}` : `${clean}`;
}

function unitSuffix(unit: string | null | undefined): string {
  const trimmed = (unit ?? "").trim();
  return trimmed ? ` ${trimmed}` : "";
}

function dedupeNumbers(nums: Array<number | null | undefined>): number[] {
  const out: number[] = [];
  for (const n of nums) {
    if (n === null || n === undefined || !Number.isFinite(n)) continue;
    const clean = roundClean(n);
    if (!out.some((existing) => Math.abs(existing - clean) <= 1e-9)) {
      out.push(clean);
    }
  }
  return out;
}

function dedupeStrings(items: Array<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const trimmed = (raw ?? "").trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

function dedupeEvidence(
  links: VerifiedEvidenceLink[]
): { evidence: VerifiedEvidenceLink[]; citedRecordIds: string[] } {
  const seen = new Set<string>();
  const evidence: VerifiedEvidenceLink[] = [];
  const citedIds: string[] = [];
  const seenIds = new Set<string>();

  for (const ev of links) {
    const key = `${ev.kind}:${ev.id}:${ev.href}`;
    if (!seen.has(key)) {
      seen.add(key);
      evidence.push(ev);
    }
    if (!seenIds.has(ev.id)) {
      seenIds.add(ev.id);
      citedIds.push(ev.id);
    }
  }
  return { evidence, citedRecordIds: citedIds };
}

function parseTimestampMs(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? null : ms;
}

export function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export function countOverviewWords(
  headline: string,
  whatChanged: Array<{ text: string }>,
  checkBeforeTrusting: Array<{ text: string }>
): number {
  let total = countWords(headline);
  for (const b of whatChanged) total += countWords(b.text);
  for (const b of checkBeforeTrusting) total += countWords(b.text);
  return total;
}

export function takeFirstSentence(text: string): string {
  const cleaned = stripUuidsFromText(text).replace(/\s+/g, " ").trim();
  if (!cleaned) return "";
  // Split at sentence punctuation followed by whitespace and an uppercase start (avoid splitting decimals like 0.42 or labels like 4.10)
  const match = cleaned.match(/^(.+?(?<!\d)[.!?])(?:\s+[A-Z0-9]|$)/);
  const first = match ? match[1] : cleaned;
  return /[.!?]$/.test(first) ? first : `${first}.`;
}

export function computeExperimentFacts(
  input: ComputeFactsInput
): ExperimentFacts {
  const uploadMap = new Map(input.uploads.map((u) => [u.id, u]));
  const sampleMap = new Map(input.samples.map((s) => [s.id, s]));
  const measMap = new Map(input.measurements.map((m) => [m.id, m]));

  const sheet = buildSheet({
    experiment: input.experiment,
    samples: input.samples,
    measurements: input.measurements,
    results: input.results,
    expectations: input.expectations,
    profiles: input.profiles,
    now: input.now ?? new Date(),
  });

  const sortedMeasurements = [...input.measurements].sort((a, b) =>
    a.name.localeCompare(b.name)
  );
  const vesselNames = Array.from(
    new Set(
      input.samples
        .map((s) => s.vessel?.trim() ?? "")
        .filter((v) => v.length > 0)
    )
  ).sort((a, b) => a.localeCompare(b));

  const primaryResults = input.results.filter((r) => r.is_primary);
  const primaryBySampleMeas = new Map<string, ResultRow>();
  for (const r of primaryResults) {
    primaryBySampleMeas.set(`${r.sample_id}:${r.measurement_id}`, r);
  }

  let factCounter = 0;
  const facts: ComputedFact[] = [];
  const nextFactId = (kind: FactKind, draft: Omit<ComputedFact, "factId" | "kind">) => {
    factCounter += 1;
    const factId = `F${factCounter}`;
    facts.push({
      factId,
      kind,
      ...draft,
      allowedEntityStrings: dedupeStrings([factId, ...draft.allowedEntityStrings]),
    });
  };

  const trends: VesselMeasurementTrend[] = [];

  // 1. Per-vessel & measurement trend calculations (flagged and unknown-time results excluded, never mixing units)
  for (const vessel of vesselNames) {
    const vesselSamples = input.samples.filter(
      (s) => (s.vessel?.trim() ?? "") === vessel
    );

    for (const meas of sortedMeasurements) {
      let excludedFlaggedCount = 0;
      let excludedUnknownTimeCount = 0;

      interface TimedNumericPoint {
        sample: Sample;
        result: ResultRow;
        sampledAtMs: number;
        sampledAtIso: string;
        value: number;
        unit: string;
      }

      const timedPoints: TimedNumericPoint[] = [];

      for (const sample of vesselSamples) {
        const res = primaryBySampleMeas.get(`${sample.id}:${meas.id}`);
        if (!res) continue;

        if (res.flagged) {
          excludedFlaggedCount += 1;
          continue;
        }
        if (res.value === null || !Number.isFinite(res.value)) continue;

        const tsMs = parseTimestampMs(sample.sampled_at);
        if (tsMs === null) {
          excludedUnknownTimeCount += 1;
          continue;
        }

        const unit = (res.unit ?? meas.unit ?? "").trim();
        timedPoints.push({
          sample,
          result: res,
          sampledAtMs: tsMs,
          sampledAtIso: new Date(tsMs).toISOString(),
          value: roundClean(res.value),
          unit,
        });
      }

      if (timedPoints.length === 0 && excludedFlaggedCount === 0 && excludedUnknownTimeCount === 0) {
        continue;
      }

      const pointsByUnit = new Map<string, TimedNumericPoint[]>();
      for (const pt of timedPoints) {
        const arr = pointsByUnit.get(pt.unit) ?? [];
        arr.push(pt);
        pointsByUnit.set(pt.unit, arr);
      }

      if (pointsByUnit.size > 1) {
        const unitLabels = Array.from(pointsByUnit.keys()).map(
          (u) => u || "unitless"
        );
        const unitEvidence = dedupeEvidence(
          timedPoints.map((pt) => ({
            id: pt.result.id,
            kind: "result" as const,
            label: `${pt.sample.label} · ${meas.name}`,
            href: `#cell-${pt.sample.id}-${meas.id}`,
          }))
        );
        nextFactId("unit_mismatch", {
          text: `${vessel} ${meas.name} has multiple units (${unitLabels.join(", ")}); values were not combined.`,
          allowedNumbers: dedupeNumbers(timedPoints.map((p) => p.value)),
          allowedEntityStrings: [
            input.experiment.code,
            vessel,
            meas.name,
            ...unitLabels,
            ...timedPoints.map((p) => p.sample.label),
          ],
          ...unitEvidence,
        });
      }

      for (const [unitKey, unitPoints] of pointsByUnit.entries()) {
        const sorted = [...unitPoints].sort((a, b) => {
          if (a.sampledAtMs !== b.sampledAtMs) {
            return a.sampledAtMs - b.sampledAtMs;
          }
          return a.sample.label.localeCompare(b.sample.label);
        });

        const first = sorted[0];
        const latest = sorted[sorted.length - 1];
        const spanHours = roundClean(
          (latest.sampledAtMs - first.sampledAtMs) / 3_600_000
        );

        if (sorted.length >= 2 && spanHours > 0) {
          const change = roundClean(latest.value - first.value);
          const uStr = unitSuffix(unitKey);
          const exclParts: string[] = [];
          if (excludedFlaggedCount > 0) {
            exclParts.push(
              `${excludedFlaggedCount} flagged value${excludedFlaggedCount === 1 ? "" : "s"} excluded`
            );
          }
          if (excludedUnknownTimeCount > 0) {
            exclParts.push(
              `${excludedUnknownTimeCount} unknown-time value${excludedUnknownTimeCount === 1 ? "" : "s"} excluded`
            );
          }
          const exclSuffix =
            exclParts.length > 0 ? ` (${exclParts.join("; ")})` : "";

          trends.push({
            vessel,
            measurementId: meas.id,
            measurementName: meas.name,
            unit: unitKey || null,
            firstSampleLabel: first.sample.label,
            firstValue: first.value,
            firstSampledAtIso: first.sampledAtIso,
            latestSampleLabel: latest.sample.label,
            latestValue: latest.value,
            latestSampledAtIso: latest.sampledAtIso,
            change,
            spanHours,
            pointCount: sorted.length,
            excludedFlaggedCount,
            excludedUnknownTimeCount,
          });

          const evLinks: VerifiedEvidenceLink[] = [
            {
              id: first.result.id,
              kind: "result",
              label: `${first.sample.label} · ${meas.name}`,
              href: `#cell-${first.sample.id}-${meas.id}`,
            },
            {
              id: latest.result.id,
              kind: "result",
              label: `${latest.sample.label} · ${meas.name}`,
              href: `#cell-${latest.sample.id}-${meas.id}`,
            },
          ];
          const deduped = dedupeEvidence(evLinks);

          nextFactId("vessel_trend", {
            text: `${vessel} ${meas.name}: ${first.value}${uStr} (${first.sample.label}) to ${latest.value}${uStr} (${latest.sample.label}), ${formatSigned(change)}${uStr} over ${spanHours} h${exclSuffix}.`,
            allowedNumbers: dedupeNumbers([
              first.value,
              latest.value,
              change,
              Math.abs(change),
              spanHours,
              sorted.length,
              excludedFlaggedCount > 0 ? excludedFlaggedCount : null,
              excludedUnknownTimeCount > 0 ? excludedUnknownTimeCount : null,
            ]),
            allowedEntityStrings: [
              input.experiment.code,
              vessel,
              meas.name,
              unitKey,
              first.sample.label,
              latest.sample.label,
            ],
            ...deduped,
          });
        } else if (sorted.length > 0) {
          const only = sorted[0];
          const uStr = unitSuffix(unitKey);
          nextFactId("insufficient_trend", {
            text: `${vessel} ${meas.name}: too little timestamped data for a trend (${sorted.length} point${sorted.length === 1 ? "" : "s"}, ${only.value}${uStr} at ${only.sample.label}).`,
            allowedNumbers: dedupeNumbers([sorted.length, only.value]),
            allowedEntityStrings: [
              input.experiment.code,
              vessel,
              meas.name,
              unitKey,
              only.sample.label,
            ],
            ...dedupeEvidence([
              {
                id: only.result.id,
                kind: "result",
                label: `${only.sample.label} · ${meas.name}`,
                href: `#cell-${only.sample.id}-${meas.id}`,
              },
            ]),
          });
        }
      }
    }
  }

  // 2. Same sampling time & same unit comparisons across vessels
  const comparisons: VesselComparison[] = [];

  for (const meas of sortedMeasurements) {
    interface TimeBucketEntry {
      vessel: string;
      sample: Sample;
      result: ResultRow;
      unit: string;
      flagged: boolean;
      value: number | null;
    }

    const byTimestamp = new Map<string, TimeBucketEntry[]>();
    for (const sample of input.samples) {
      const vessel = sample.vessel?.trim();
      if (!vessel) continue;
      const tsMs = parseTimestampMs(sample.sampled_at);
      if (tsMs === null) continue;
      const res = primaryBySampleMeas.get(`${sample.id}:${meas.id}`);
      if (!res) continue;
      if (!res.flagged && (res.value === null || !Number.isFinite(res.value))) {
        continue;
      }

      const iso = new Date(tsMs).toISOString();
      const arr = byTimestamp.get(iso) ?? [];
      arr.push({
        vessel,
        sample,
        result: res,
        unit: (res.unit ?? meas.unit ?? "").trim(),
        flagged: res.flagged,
        value: res.value !== null ? roundClean(res.value) : null,
      });
      byTimestamp.set(iso, arr);
    }

    const sortedTimestamps = Array.from(byTimestamp.keys()).sort((a, b) =>
      a.localeCompare(b)
    );

    for (const tsIso of sortedTimestamps) {
      const entries = byTimestamp.get(tsIso) ?? [];
      const unflaggedEntries = entries.filter(
        (e): e is TimeBucketEntry & { value: number } =>
          !e.flagged && e.value !== null
      );
      const flaggedVessels = Array.from(
        new Set(entries.filter((e) => e.flagged).map((e) => e.vessel))
      ).sort((a, b) => a.localeCompare(b));

      const distinctUnits = new Set(unflaggedEntries.map((e) => e.unit));
      const tsIst = formatIst(tsIso);

      if (distinctUnits.size > 1) {
        const unitLabels = Array.from(distinctUnits).map((u) => u || "unitless");
        const ev = dedupeEvidence(
          unflaggedEntries.map((e) => ({
            id: e.result.id,
            kind: "result" as const,
            label: `${e.sample.label} · ${meas.name}`,
            href: `#cell-${e.sample.id}-${meas.id}`,
          }))
        );
        nextFactId("unit_mismatch", {
          text: `${meas.name} at ${tsIst} has different units (${unitLabels.join(", ")}); vessels not compared.`,
          allowedNumbers: dedupeNumbers(unflaggedEntries.map((e) => e.value)),
          allowedEntityStrings: [
            input.experiment.code,
            meas.name,
            tsIst,
            ...unitLabels,
            ...unflaggedEntries.flatMap((e) => [e.vessel, e.sample.label]),
          ],
          ...ev,
        });
      }

      const byUnit = new Map<string, Array<TimeBucketEntry & { value: number }>>();
      for (const e of unflaggedEntries) {
        const list = byUnit.get(e.unit) ?? [];
        list.push(e);
        byUnit.set(e.unit, list);
      }

      for (const [unitKey, unitGroup] of byUnit.entries()) {
        // Keep one point per vessel at this exact sampling time
        const perVessel = new Map<string, TimeBucketEntry & { value: number }>();
        for (const item of unitGroup) {
          if (!perVessel.has(item.vessel)) {
            perVessel.set(item.vessel, item);
          }
        }
        const distinctEntries = Array.from(perVessel.values()).sort((a, b) =>
          a.vessel.localeCompare(b.vessel)
        );
        if (distinctEntries.length < 2) continue;

        let minEntry = distinctEntries[0];
        let maxEntry = distinctEntries[0];
        for (const item of distinctEntries) {
          if (item.value < minEntry.value) minEntry = item;
          if (item.value > maxEntry.value) maxEntry = item;
        }
        const diff = roundClean(maxEntry.value - minEntry.value);
        const uStr = unitSuffix(unitKey);
        const exclNote =
          flaggedVessels.length > 0
            ? ` (flagged ${flaggedVessels.join(", ")} excluded)`
            : "";

        comparisons.push({
          measurementId: meas.id,
          measurementName: meas.name,
          unit: unitKey || null,
          sampledAtIso: tsIso,
          entries: distinctEntries.map((e) => ({
            vessel: e.vessel,
            sampleLabel: e.sample.label,
            value: e.value,
            resultId: e.result.id,
            sampleId: e.sample.id,
          })),
          minVessel: minEntry.vessel,
          minValue: minEntry.value,
          maxVessel: maxEntry.vessel,
          maxValue: maxEntry.value,
          difference: diff,
          excludedFlaggedVessels: flaggedVessels,
        });

        const ev = dedupeEvidence(
          distinctEntries.map((e) => ({
            id: e.result.id,
            kind: "result" as const,
            label: `${e.sample.label} · ${meas.name}`,
            href: `#cell-${e.sample.id}-${meas.id}`,
          }))
        );

        nextFactId("vessel_comparison", {
          text: `At ${tsIst}, ${meas.name}: ${distinctEntries
            .map((e) => `${e.vessel} ${e.value}${uStr}`)
            .join(" vs ")} (diff ${diff}${uStr})${exclNote}.`,
          allowedNumbers: dedupeNumbers([
            ...distinctEntries.map((e) => e.value),
            diff,
            flaggedVessels.length > 0 ? flaggedVessels.length : null,
          ]),
          allowedEntityStrings: [
            input.experiment.code,
            meas.name,
            unitKey,
            tsIst,
            ...distinctEntries.flatMap((e) => [e.vessel, e.sample.label]),
            ...flaggedVessels,
          ],
          ...ev,
        });
      }
    }
  }

  // 3. Unknown sampling-time exclusion note
  const unknownTimeResults = primaryResults.filter((r) => {
    const sample = sampleMap.get(r.sample_id);
    if (!sample) return false;
    return parseTimestampMs(sample.sampled_at) === null;
  });
  if (unknownTimeResults.length > 0) {
    const unknownSamples = Array.from(
      new Set(
        unknownTimeResults
          .map((r) => sampleMap.get(r.sample_id)?.label)
          .filter((l): l is string => Boolean(l))
      )
    );
    const ev = dedupeEvidence(
      unknownTimeResults.slice(0, 3).map((r) => {
        const sLabel = sampleMap.get(r.sample_id)?.label ?? "Sample";
        const mName = measMap.get(r.measurement_id)?.name ?? "Measurement";
        return {
          id: r.id,
          kind: "result" as const,
          label: `${sLabel} · ${mName}`,
          href: `#cell-${r.sample_id}-${r.measurement_id}`,
        };
      })
    );
    nextFactId("unknown_time_note", {
      text: `${unknownTimeResults.length} result${unknownTimeResults.length === 1 ? "" : "s"} with unknown sampling time (${unknownSamples.join(", ")}) excluded from trends and comparisons.`,
      allowedNumbers: [unknownTimeResults.length],
      allowedEntityStrings: [
        input.experiment.code,
        ...unknownSamples,
        ...unknownTimeResults
          .map((r) => measMap.get(r.measurement_id)?.name)
          .filter((m): m is string => Boolean(m)),
      ],
      ...ev,
    });
  }

  // 4. Flagged and missing cells from the experiment sheet
  const missingCells: MissingCellFactInfo[] = [];
  const flaggedCells: FlaggedCellFactInfo[] = [];

  for (const row of sheet.rows) {
    for (const col of sheet.columns) {
      const cell = row.cells[col.id];
      if (!cell) continue;

      if (cell.status === "missing") {
        missingCells.push({
          sampleId: row.sample.id,
          sampleLabel: row.sample.label,
          measurementId: col.id,
          measurementName: col.name,
          contactName: cell.contact.contactName,
          href: `#cell-${row.sample.id}-${col.id}`,
        });
      } else if (cell.status === "flagged" && cell.primaryResult) {
        const res = cell.primaryResult;
        const unit = res.unit ?? col.unit ?? null;
        const valueDisplay =
          res.value !== null
            ? `${roundClean(res.value)}${unitSuffix(unit)}`
            : res.value_text ?? "Flagged";
        const upload = res.upload_id ? uploadMap.get(res.upload_id) ?? null : null;

        flaggedCells.push({
          resultId: res.id,
          sampleId: row.sample.id,
          sampleLabel: row.sample.label,
          vessel: row.sample.vessel,
          measurementId: col.id,
          measurementName: col.name,
          valueDisplay,
          numericValue: res.value !== null ? roundClean(res.value) : null,
          unit,
          href: `#cell-${row.sample.id}-${col.id}`,
          uploadId: upload?.id ?? null,
          uploadFilename: upload?.filename ?? null,
        });

        const evLinks: VerifiedEvidenceLink[] = [
          {
            id: res.id,
            kind: "result",
            label: `${row.sample.label} · ${col.name}`,
            href: `#cell-${row.sample.id}-${col.id}`,
          },
        ];
        if (upload) {
          evLinks.push({
            id: upload.id,
            kind: "upload",
            label: `File: ${upload.filename}`,
            href: `/review/${upload.id}`,
          });
        }
        const deduped = dedupeEvidence(evLinks);

        nextFactId("flagged_cell", {
          text: `Flagged ${col.name} = ${valueDisplay} in sample ${row.sample.label} is excluded from trends.`,
          allowedNumbers: dedupeNumbers([
            1,
            res.value,
            res.raw_value,
            res.dilution,
          ]),
          allowedEntityStrings: dedupeStrings([
            input.experiment.code,
            row.sample.label,
            row.sample.vessel,
            col.name,
            unit,
            upload?.filename,
          ]),
          ...deduped,
        });
      }
    }
  }

  if (missingCells.length > 0) {
    const sampleLabels = Array.from(
      new Set(missingCells.map((m) => m.sampleLabel))
    );
    const measNames = Array.from(
      new Set(missingCells.map((m) => m.measurementName))
    );
    const ev = dedupeEvidence(
      missingCells.slice(0, 3).map((m) => ({
        id: m.sampleId,
        kind: "sample" as const,
        label: `${m.sampleLabel} · ${m.measurementName}`,
        href: m.href,
      }))
    );

    nextFactId("missing_summary", {
      text: `${missingCells.length} overdue missing cell${missingCells.length === 1 ? "" : "s"} (${sampleLabels.slice(0, 3).join(", ")}${sampleLabels.length > 3 ? "..." : ""}).`,
      allowedNumbers: [missingCells.length],
      allowedEntityStrings: dedupeStrings([
        input.experiment.code,
        ...sampleLabels,
        ...measNames,
        ...missingCells.map((m) => m.contactName),
      ]),
      ...ev,
    });
  }

  // 5. Pending/failed uploads
  const pendingUploads = input.uploads.filter(
    (u) =>
      u.state === "needs_review" ||
      u.state === "failed" ||
      u.state === "unsorted"
  );
  for (const up of pendingUploads) {
    nextFactId("upload_pending", {
      text: `File ${up.filename} is ${up.state.replace("_", " ")} and unconfirmed.`,
      allowedNumbers: [1],
      allowedEntityStrings: [input.experiment.code, up.filename],
      evidence: [
        {
          id: up.id,
          kind: "upload",
          label: `File: ${up.filename}`,
          href: `/review/${up.id}`,
        },
      ],
      citedRecordIds: [up.id],
    });
  }

  // 6. Insufficient trend notice when no trends exist
  const hasEnoughDataForTrend = trends.length > 0;
  if (!hasEnoughDataForTrend) {
    const flaggedNote =
      flaggedCells.length > 0
        ? ` (${flaggedCells.length} flagged value${flaggedCells.length === 1 ? "" : "s"} excluded)`
        : "";
    const ev = dedupeEvidence(
      primaryResults.slice(0, 2).map((r) => {
        const sLabel = sampleMap.get(r.sample_id)?.label ?? "Sample";
        const mName = measMap.get(r.measurement_id)?.name ?? "Measurement";
        return {
          id: r.id,
          kind: "result" as const,
          label: `${sLabel} · ${mName}`,
          href: `#cell-${r.sample_id}-${r.measurement_id}`,
        };
      })
    );
    nextFactId("insufficient_trend", {
      text: `Too little unflagged timestamped data to compute a trend${flaggedNote}.`,
      allowedNumbers:
        flaggedCells.length > 0 ? [flaggedCells.length] : [],
      allowedEntityStrings: [input.experiment.code],
      ...ev,
    });
  }

  return {
    experimentCode: input.experiment.code,
    experimentName: input.experiment.name,
    hasEnoughDataForTrend,
    facts,
    trends,
    comparisons,
    missingCells,
    flaggedCells,
    counts: {
      samples: input.samples.length,
      confirmedResults: primaryResults.length,
      uploads: input.uploads.length,
      missing: sheet.counts.missing,
      flagged: sheet.counts.flagged,
      pending: sheet.counts.pending,
      pendingUploads: pendingUploads.length,
    },
  };
}

function factToBullet(fact: ComputedFact): StoredOverviewBullet {
  return {
    text: fact.text,
    fact_ids: [fact.factId],
    cited_ids: fact.citedRecordIds,
    evidence: fact.evidence,
  };
}

export function buildFallbackOverviewFromFacts(
  facts: ExperimentFacts
): StoredOverviewPayload {
  const trendFacts = facts.facts.filter((f) => f.kind === "vessel_trend");
  const compFacts = facts.facts.filter((f) => f.kind === "vessel_comparison");
  const insufFacts = facts.facts.filter((f) => f.kind === "insufficient_trend");

  const trustFacts = facts.facts.filter(
    (f) =>
      f.kind === "flagged_cell" ||
      f.kind === "unit_mismatch" ||
      f.kind === "unknown_time_note" ||
      f.kind === "missing_summary" ||
      f.kind === "upload_pending"
  );

  let headline: string;
  if (facts.trends.length > 0) {
    const top = facts.trends[0];
    const uStr = unitSuffix(top.unit);
    headline = `${top.vessel} ${top.measurementName} moved from ${top.firstValue}${uStr} to ${top.latestValue}${uStr} (${formatSigned(top.change)}${uStr} over ${top.spanHours} h).`;
  } else if (facts.counts.confirmedResults > 0) {
    headline = `${facts.experimentCode} has too little unflagged timestamped data for a trend.`;
  } else {
    headline = `${facts.experimentCode} has no confirmed results yet.`;
  }

  let whatChanged: StoredOverviewBullet[] = [];
  if (trendFacts.length > 0) {
    const selectedTrends = trendFacts.slice(0, compFacts.length > 0 ? 2 : 3);
    whatChanged = selectedTrends.map(factToBullet);
    if (compFacts.length > 0 && whatChanged.length < 3) {
      whatChanged.push(factToBullet(compFacts[0]));
    }
  } else if (compFacts.length > 0) {
    whatChanged = compFacts.slice(0, 2).map(factToBullet);
    if (insufFacts.length > 0 && whatChanged.length < 3) {
      whatChanged.push(factToBullet(insufFacts[0]));
    }
  } else if (insufFacts.length > 0) {
    whatChanged = [factToBullet(insufFacts[0])];
  }

  let checkBeforeTrusting: StoredOverviewBullet[] = trustFacts
    .slice(0, 2)
    .map(factToBullet);

  // Enforce 80-word maximum across headline + bullets
  while (
    countOverviewWords(headline, whatChanged, checkBeforeTrusting) > 80 &&
    (whatChanged.length > 1 || checkBeforeTrusting.length > 1 || (whatChanged.length > 0 && checkBeforeTrusting.length > 0))
  ) {
    if (whatChanged.length > checkBeforeTrusting.length && whatChanged.length > 1) {
      whatChanged = whatChanged.slice(0, -1);
    } else if (checkBeforeTrusting.length > 1) {
      checkBeforeTrusting = checkBeforeTrusting.slice(0, -1);
    } else if (whatChanged.length > 1) {
      whatChanged = whatChanged.slice(0, -1);
    } else {
      break;
    }
  }

  const statements = toCompatibleStatements(whatChanged, checkBeforeTrusting);

  return {
    headline,
    what_changed: whatChanged,
    check_before_trusting: checkBeforeTrusting,
    source: "facts_fallback",
    word_count: countOverviewWords(headline, whatChanged, checkBeforeTrusting),
    executive_summary: headline,
    statements,
    prompt_version: OVERVIEW_PROMPT_VERSION,
    counts: {
      samples: facts.counts.samples,
      confirmed_results: facts.counts.confirmedResults,
      uploads: facts.counts.uploads,
      missing_gaps: facts.counts.missing,
      flagged_results: facts.counts.flagged,
    },
  };
}

export function toCompatibleStatements(
  whatChanged: StoredOverviewBullet[],
  checkBeforeTrusting: StoredOverviewBullet[]
): StoredOverviewStatement[] {
  return [
    ...whatChanged.map((b) => ({
      text: b.text,
      category: "observation" as const,
      cited_ids: b.cited_ids,
      evidence: b.evidence,
      limitations: [],
    })),
    ...checkBeforeTrusting.map((b) => ({
      text: b.text,
      category: "warning" as const,
      cited_ids: b.cited_ids,
      evidence: b.evidence,
      limitations: [],
    })),
  ];
}

export interface ProjectExperimentOverviewRow {
  experimentId: string;
  code: string;
  name: string;
  href: string;
  headline: string;
  gapCount: number;
  flaggedCount: number;
  outdated: boolean;
  hasSavedSummary: boolean;
}

export function buildProjectExperimentOverviews(input: {
  experiments: Experiment[];
  samples: Sample[];
  measurements: Measurement[];
  results: ResultRow[];
  expectations: ExpectationRow[];
  uploads: UploadRow[];
  latestSummaryByExperiment: Record<string, SummaryRow>;
  profiles: Profile[];
  now?: Date | string | number;
}): ProjectExperimentOverviewRow[] {
  const now = input.now ?? new Date();

  return input.experiments.map((exp) => {
    const expSamples = input.samples.filter((s) => s.experiment_id === exp.id);
    const sampleIds = new Set(expSamples.map((s) => s.id));
    const expResults = input.results.filter((r) => sampleIds.has(r.sample_id));
    const expExpectations = input.expectations.filter(
      (ex) => ex.experiment_id === exp.id
    );
    const expUploads = input.uploads.filter((u) => u.experiment_id === exp.id);

    const facts = computeExperimentFacts({
      experiment: exp,
      samples: expSamples,
      measurements: input.measurements,
      results: expResults,
      expectations: expExpectations,
      uploads: expUploads,
      profiles: input.profiles,
      now,
    });

    const summary = input.latestSummaryByExperiment[exp.id] ?? null;
    const fallback = buildFallbackOverviewFromFacts(facts);
    const headline = summary
      ? takeFirstSentence(
          summary.sentences.headline || summary.sentences.executive_summary
        ) || fallback.headline!
      : fallback.headline!;

    return {
      experimentId: exp.id,
      code: exp.code,
      name: exp.name,
      href: `/experiments/${exp.id}?view=overview`,
      headline,
      gapCount: facts.counts.missing,
      flaggedCount: facts.counts.flagged,
      outdated: summary ? isSummaryOutdated(summary) : false,
      hasSavedSummary: Boolean(summary),
    };
  });
}
