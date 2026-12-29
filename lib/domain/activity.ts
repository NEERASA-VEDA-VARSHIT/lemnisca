import type {
  AuditLogRow,
  Experiment,
  Measurement,
  Profile,
  Project,
  ResultRow,
  Sample,
  UploadRow,
} from "@/lib/db/types";
import { formatIst } from "./time";

const UUID_REGEX =
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;

const UPLOAD_STATE_LABEL: Record<string, string> = {
  uploading: "Uploading",
  stored: "Stored",
  reading: "Reading",
  needs_review: "Needs review",
  confirmed: "Confirmed",
  unsorted: "Unsorted",
  failed: "Failed",
};

export interface ActivityFormatContext {
  profiles?: Array<Pick<Profile, "id" | "name">>;
  projects?: Array<Pick<Project, "id" | "name">>;
  experiments?: Array<Pick<Experiment, "id" | "code" | "name">>;
  samples?: Array<Pick<Sample, "id" | "label" | "experiment_id">>;
  measurements?: Array<Pick<Measurement, "id" | "name" | "unit">>;
  uploads?: Array<Pick<UploadRow, "id" | "filename" | "experiment_id">>;
  results?: Array<Pick<ResultRow, "id" | "sample_id" | "measurement_id">>;
}

export interface FormattedActivity {
  id: number;
  actor: string;
  sentence: string;
  changeSummary: string | null;
  experimentId: string | null;
  href: string | null;
  at: string;
  dayKey: string;
  dayLabel: string;
  timeLabel: string;
}

function stripUuids(text: string): string {
  return text
    .replace(UUID_REGEX, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function truncateText(text: string, max = 64): string {
  const clean = stripUuids(text).replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1)}…`;
}

function shortActorName(fullName: string): string {
  const trimmed = fullName.trim();
  if (!trimmed) return "Team member";
  return trimmed.split(/\s+/)[0] || trimmed;
}

function formatDayAndTimeIst(iso: string): {
  dayKey: string;
  dayLabel: string;
  timeLabel: string;
} {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return { dayKey: "unknown", dayLabel: "Unknown date", timeLabel: "—" };
  }

  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const year = parts.find((p) => p.type === "year")?.value ?? "0000";
  const month = parts.find((p) => p.type === "month")?.value ?? "00";
  const day = parts.find((p) => p.type === "day")?.value ?? "00";
  const dayKey = `${year}-${month}-${day}`;

  const dayLabel = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(d);

  const timeOnly = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);

  return {
    dayKey,
    dayLabel,
    timeLabel: `${timeOnly} IST`,
  };
}

function formatMeasuredValue(
  obj: Record<string, unknown> | null,
  defaultUnit: string | null | undefined
): string | null {
  if (!obj) return null;
  const unit =
    typeof obj.unit === "string" && obj.unit.trim()
      ? obj.unit.trim()
      : defaultUnit?.trim() || null;

  if (typeof obj.value_text === "string" && obj.value_text.trim()) {
    return truncateText(obj.value_text.trim(), 40);
  }
  if (typeof obj.value === "number" && !Number.isNaN(obj.value)) {
    return unit ? `${obj.value} ${unit}` : `${obj.value}`;
  }
  if (typeof obj.value === "string" && obj.value.trim()) {
    return unit ? `${obj.value.trim()} ${unit}` : obj.value.trim();
  }
  return null;
}

function formatUploadState(raw: unknown): string {
  if (typeof raw !== "string" || !raw) return "Unknown";
  return UPLOAD_STATE_LABEL[raw] ?? raw.replace(/_/g, " ");
}

export function formatActivityEvent(
  row: AuditLogRow,
  ctx: ActivityFormatContext
): FormattedActivity {
  const profileMap = new Map((ctx.profiles ?? []).map((p) => [p.id, p]));
  const projectMap = new Map((ctx.projects ?? []).map((p) => [p.id, p]));
  const experimentMap = new Map((ctx.experiments ?? []).map((e) => [e.id, e]));
  const sampleMap = new Map((ctx.samples ?? []).map((s) => [s.id, s]));
  const measMap = new Map((ctx.measurements ?? []).map((m) => [m.id, m]));
  const uploadMap = new Map((ctx.uploads ?? []).map((u) => [u.id, u]));
  const resultMap = new Map((ctx.results ?? []).map((r) => [r.id, r]));

  const op: "add" | "update" | "remove" =
    !row.old && row.new ? "add" : row.old && !row.new ? "remove" : "update";
  const payload = row.new ?? row.old ?? {};
  const oldObj = row.old;
  const newObj = row.new;

  // "System" ONLY when there is no user_id
  const profileName = row.user_id ? profileMap.get(row.user_id)?.name : null;
  const actor = !row.user_id
    ? "System"
    : profileName
      ? shortActorName(profileName)
      : "A team member";

  const { dayKey, dayLabel, timeLabel } = formatDayAndTimeIst(row.at);

  const resolveSample = (id: unknown) =>
    typeof id === "string" ? sampleMap.get(id) : undefined;
  const resolveMeas = (id: unknown) =>
    typeof id === "string" ? measMap.get(id) : undefined;
  const resolveUpload = (id: unknown) =>
    typeof id === "string" ? uploadMap.get(id) : undefined;
  const resolveProfileName = (id: unknown, fallback = "Unassigned") =>
    typeof id === "string"
      ? shortActorName(profileMap.get(id)?.name ?? "Team member")
      : fallback;

  let sentence = `${actor} made a workspace update`;
  let changeSummary: string | null = null;
  let experimentId: string | null = null;
  let href: string | null = null;

  const payloadExpId =
    typeof payload.experiment_id === "string" ? payload.experiment_id : null;
  if (payloadExpId) {
    experimentId = payloadExpId;
  }

  switch (row.table_name) {
    case "results": {
      const sample = resolveSample(payload.sample_id);
      const meas = resolveMeas(payload.measurement_id);
      const sampleLabel = sample?.label ?? "a sample";
      const measName = meas?.name ?? "a measurement";
      if (sample?.experiment_id) {
        experimentId = sample.experiment_id;
      }
      if (experimentId && sample && meas) {
        href = `/experiments/${experimentId}?view=data#cell-${sample.id}-${meas.id}`;
      } else if (experimentId) {
        href = `/experiments/${experimentId}?view=data`;
      }

      const oldVal = formatMeasuredValue(oldObj, meas?.unit);
      const newVal = formatMeasuredValue(newObj, meas?.unit);

      if (op === "add") {
        sentence = newVal
          ? `${actor} added ${measName} = ${newVal} for sample ${sampleLabel}`
          : `${actor} added ${measName} for sample ${sampleLabel}`;
      } else if (op === "remove") {
        sentence = oldVal
          ? `${actor} removed ${measName} (${oldVal}) for sample ${sampleLabel}`
          : `${actor} removed ${measName} for sample ${sampleLabel}`;
      } else if (oldObj && newObj) {
        const changes: string[] = [];
        const flaggedChanged = oldObj.flagged !== newObj.flagged;
        const primaryChanged = oldObj.is_primary !== newObj.is_primary;
        const valueChanged =
          oldObj.value !== newObj.value ||
          oldObj.value_text !== newObj.value_text ||
          oldObj.raw_value !== newObj.raw_value ||
          oldObj.dilution !== newObj.dilution ||
          oldObj.unit !== newObj.unit;
        const uploadChanged = oldObj.upload_id !== newObj.upload_id;

        if (flaggedChanged && !valueChanged && !primaryChanged) {
          sentence = newObj.flagged
            ? `${actor} flagged ${measName} for sample ${sampleLabel}`
            : `${actor} unflagged ${measName} for sample ${sampleLabel}`;
          changes.push(
            `${oldObj.flagged ? "Flagged" : "Unflagged"} → ${
              newObj.flagged ? "Flagged" : "Unflagged"
            }`
          );
        } else if (primaryChanged && !valueChanged) {
          sentence = newObj.is_primary
            ? `${actor} set primary ${measName}${newVal ? ` (${newVal})` : ""} for sample ${sampleLabel}`
            : `${actor} replaced primary ${measName} for sample ${sampleLabel}`;
          changes.push(
            `Primary: ${oldObj.is_primary ? "Yes" : "No"} → ${
              newObj.is_primary ? "Yes" : "No"
            }`
          );
        } else if (uploadChanged && !valueChanged && !flaggedChanged && !primaryChanged) {
          const newFile = resolveUpload(newObj.upload_id)?.filename ?? "a source file";
          const oldFile = resolveUpload(oldObj.upload_id)?.filename ?? "Manual entry";
          sentence = `${actor} linked ${newFile} to ${measName} for sample ${sampleLabel}`;
          changes.push(`${oldFile} → ${newFile}`);
        } else {
          sentence = `${actor} updated ${measName} for sample ${sampleLabel}`;
          if (valueChanged) {
            changes.push(`${oldVal ?? "Blank"} → ${newVal ?? "Blank"}`);
          }
          if (flaggedChanged) {
            changes.push(
              `${oldObj.flagged ? "Flagged" : "Unflagged"} → ${
                newObj.flagged ? "Flagged" : "Unflagged"
              }`
            );
          }
          if (primaryChanged) {
            changes.push(
              `Primary: ${oldObj.is_primary ? "Yes" : "No"} → ${
                newObj.is_primary ? "Yes" : "No"
              }`
            );
          }
        }
        changeSummary = changes.length > 0 ? changes.join("; ") : null;
      }
      break;
    }

    case "uploads": {
      const filename =
        typeof payload.filename === "string" && payload.filename.trim()
          ? payload.filename.trim()
          : "a file";
      if (row.record_id && op !== "remove") {
        href = `/review/${row.record_id}`;
      } else if (experimentId) {
        href = `/experiments/${experimentId}?view=files`;
      }

      if (op === "add") {
        sentence = `${actor} uploaded ${filename}`;
      } else if (op === "remove") {
        sentence = `${actor} removed ${filename}`;
      } else if (oldObj && newObj) {
        const changes: string[] = [];
        if (oldObj.state !== newObj.state) {
          sentence =
            newObj.state === "confirmed"
              ? `${actor} confirmed results from ${filename}`
              : `${actor} updated ${filename}`;
          changes.push(
            `${formatUploadState(oldObj.state)} → ${formatUploadState(newObj.state)}`
          );
        } else {
          sentence = `${actor} updated ${filename}`;
        }
        if (oldObj.error !== newObj.error && typeof newObj.error === "string" && newObj.error) {
          changes.push(`Note: ${truncateText(newObj.error, 48)}`);
        }
        changeSummary = changes.length > 0 ? changes.join("; ") : null;
      }
      break;
    }

    case "samples": {
      const label =
        typeof payload.label === "string" ? payload.label : "a sample";
      if (experimentId && row.record_id) {
        href = `/experiments/${experimentId}?view=data#sample-${row.record_id}`;
      } else if (experimentId) {
        href = `/experiments/${experimentId}?view=data`;
      }

      if (op === "add") {
        sentence = `${actor} added sample ${label}`;
      } else if (op === "remove") {
        sentence = `${actor} removed sample ${label}`;
      } else if (oldObj && newObj) {
        sentence = `${actor} updated sample ${label}`;
        const changes: string[] = [];
        if (oldObj.label !== newObj.label) {
          changes.push(`${String(oldObj.label ?? "—")} → ${String(newObj.label ?? "—")}`);
        }
        if (oldObj.vessel !== newObj.vessel) {
          changes.push(
            `Vessel: ${String(oldObj.vessel || "None")} → ${String(newObj.vessel || "None")}`
          );
        }
        if (oldObj.sampled_at !== newObj.sampled_at) {
          const oldTime =
            typeof oldObj.sampled_at === "string"
              ? formatIst(oldObj.sampled_at)
              : "Unknown";
          const newTime =
            typeof newObj.sampled_at === "string"
              ? formatIst(newObj.sampled_at)
              : "Unknown";
          changes.push(`Sampled time: ${oldTime} → ${newTime}`);
        }
        changeSummary = changes.length > 0 ? changes.join("; ") : null;
      }
      break;
    }

    case "expectations": {
      const meas = resolveMeas(payload.measurement_id);
      const sample = resolveSample(payload.sample_id);
      const measName = meas?.name ?? "a measurement";
      const scope = sample ? `sample ${sample.label}` : "all samples";
      if (experimentId) {
        href = `/experiments/${experimentId}?view=configure`;
      }

      if (op === "add") {
        sentence = payload.needed
          ? `${actor} marked ${measName} as expected for ${scope}`
          : `${actor} marked ${measName} as not needed for ${scope}`;
      } else if (op === "remove") {
        sentence = `${actor} removed ${measName} requirement for ${scope}`;
      } else if (oldObj && newObj) {
        const changes: string[] = [];
        if (oldObj.needed !== newObj.needed) {
          sentence = newObj.needed
            ? `${actor} marked ${measName} as expected for ${scope}`
            : `${actor} marked ${measName} as not needed for ${scope}`;
          changes.push(
            `${oldObj.needed ? "Expected" : "Not needed"} → ${
              newObj.needed ? "Expected" : "Not needed"
            }`
          );
        } else if (oldObj.contact_id !== newObj.contact_id) {
          sentence = `${actor} updated contact for ${measName} (${scope})`;
        } else {
          sentence = `${actor} updated ${measName} requirement for ${scope}`;
        }
        if (oldObj.contact_id !== newObj.contact_id) {
          changes.push(
            `Contact: ${resolveProfileName(oldObj.contact_id, "Default")} → ${resolveProfileName(
              newObj.contact_id,
              "Default"
            )}`
          );
        }
        changeSummary = changes.length > 0 ? changes.join("; ") : null;
      }
      break;
    }

    case "comments": {
      const linkedResult =
        typeof payload.result_id === "string"
          ? resultMap.get(payload.result_id)
          : undefined;
      const linkedSample = linkedResult
        ? resolveSample(linkedResult.sample_id)
        : undefined;
      const linkedMeas = linkedResult
        ? resolveMeas(linkedResult.measurement_id)
        : undefined;
      const targetSuffix =
        linkedSample && linkedMeas
          ? ` on ${linkedMeas.name} for sample ${linkedSample.label}`
          : "";

      if (experimentId) {
        href = `/experiments/${experimentId}?view=discussion`;
      }

      if (op === "add") {
        sentence = `${actor} commented${targetSuffix}`;
      } else if (op === "remove") {
        sentence = `${actor} deleted a comment${targetSuffix}`;
      } else if (oldObj && newObj) {
        sentence = `${actor} edited a comment${targetSuffix}`;
        if (oldObj.body !== newObj.body) {
          changeSummary = `${truncateText(String(oldObj.body ?? ""), 40)} → ${truncateText(
            String(newObj.body ?? ""),
            40
          )}`;
        }
      }
      break;
    }

    case "experiments": {
      const exp = row.record_id ? experimentMap.get(row.record_id) : undefined;
      if (row.record_id) experimentId = row.record_id;
      const code =
        typeof payload.code === "string" ? payload.code : exp?.code ?? "";
      const expName =
        typeof payload.name === "string" ? payload.name : exp?.name ?? "experiment";
      const label = code || expName;
      if (experimentId && op !== "remove") {
        href = `/experiments/${experimentId}`;
      }

      if (op === "add") {
        sentence = `${actor} created experiment ${code ? `${code} (${expName})` : expName}`;
      } else if (op === "remove") {
        sentence = `${actor} removed experiment ${label}`;
      } else if (oldObj && newObj) {
        const changes: string[] = [];
        if (oldObj.human_summary !== newObj.human_summary) {
          sentence = `${actor} updated summary for ${label}`;
          changes.push(
            `${truncateText(String(oldObj.human_summary || "Empty"), 40)} → ${truncateText(
              String(newObj.human_summary || "Empty"),
              40
            )}`
          );
        } else if (oldObj.owner_id !== newObj.owner_id) {
          sentence = `${actor} changed owner for ${label}`;
          changes.push(
            `${resolveProfileName(oldObj.owner_id)} → ${resolveProfileName(
              newObj.owner_id
            )}`
          );
        } else if (oldObj.name !== newObj.name) {
          sentence = `${actor} renamed ${label}`;
          changes.push(
            `${truncateText(String(oldObj.name ?? ""), 40)} → ${truncateText(
              String(newObj.name ?? ""),
              40
            )}`
          );
        } else {
          sentence = `${actor} updated experiment ${label}`;
        }
        changeSummary = changes.length > 0 ? changes.join("; ") : null;
      }
      break;
    }

    case "projects": {
      const proj = row.record_id ? projectMap.get(row.record_id) : undefined;
      const name =
        typeof payload.name === "string"
          ? payload.name
          : proj?.name ?? "a project";
      if (row.record_id && op !== "remove") {
        href = `/projects/${row.record_id}`;
      }
      if (op === "add") {
        sentence = `${actor} created project ${name}`;
      } else if (op === "remove") {
        sentence = `${actor} removed project ${name}`;
      } else if (oldObj && newObj) {
        sentence = `${actor} updated project ${name}`;
        const changes: string[] = [];
        if (oldObj.name !== newObj.name) {
          changes.push(`${String(oldObj.name ?? "—")} → ${String(newObj.name ?? "—")}`);
        }
        if (oldObj.description !== newObj.description) {
          changes.push(
            `${truncateText(String(oldObj.description || "Empty"), 40)} → ${truncateText(
              String(newObj.description || "Empty"),
              40
            )}`
          );
        }
        changeSummary = changes.length > 0 ? changes.join("; ") : null;
      }
      break;
    }

    case "measurements": {
      const mName =
        typeof payload.name === "string" ? payload.name : "a measurement";
      href = "/admin";
      if (op === "add") {
        const unit = typeof payload.unit === "string" && payload.unit ? ` (${payload.unit})` : "";
        sentence = `${actor} added measurement ${mName}${unit}`;
      } else if (op === "remove") {
        sentence = `${actor} removed measurement ${mName}`;
      } else if (oldObj && newObj) {
        sentence = `${actor} updated measurement ${mName}`;
        const changes: string[] = [];
        if (oldObj.unit !== newObj.unit) {
          changes.push(
            `Unit: ${String(oldObj.unit || "Unitless")} → ${String(
              newObj.unit || "Unitless"
            )}`
          );
        }
        if (oldObj.due_hours !== newObj.due_hours) {
          changes.push(
            `Due window: ${String(oldObj.due_hours ?? "—")}h → ${String(
              newObj.due_hours ?? "—"
            )}h`
          );
        }
        if (oldObj.contact_id !== newObj.contact_id) {
          changes.push(
            `Default contact: ${resolveProfileName(oldObj.contact_id)} → ${resolveProfileName(
              newObj.contact_id
            )}`
          );
        }
        changeSummary = changes.length > 0 ? changes.join("; ") : null;
      }
      break;
    }

    case "profiles": {
      const memberName =
        typeof payload.name === "string" ? payload.name : "a member";
      href = "/admin";
      if (op === "add") {
        sentence = `${actor} added member ${memberName}`;
      } else if (op === "remove") {
        sentence = `${actor} removed member ${memberName}`;
      } else if (oldObj && newObj) {
        sentence = `${actor} updated role for ${memberName}`;
        if (oldObj.role !== newObj.role) {
          changeSummary = `${String(oldObj.role ?? "—")} → ${String(newObj.role ?? "—")}`;
        }
      }
      break;
    }

    default: {
      sentence = `${actor} updated workspace record`;
      break;
    }
  }

  return {
    id: row.id,
    actor,
    sentence: stripUuids(sentence),
    changeSummary: changeSummary ? stripUuids(changeSummary) : null,
    experimentId,
    href,
    at: row.at,
    dayKey,
    dayLabel,
    timeLabel,
  };
}
