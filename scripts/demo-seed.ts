import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

function loadLocalEnv() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (fs.existsSync(envPath) && typeof process.loadEnvFile === "function") {
    process.loadEnvFile(envPath);
  }
}

loadLocalEnv();

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(1);
}

const admin = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const SEED_FILENAME = "synthetic-flask-a-od600.csv";
const SEED_CSV_CONTENT = [
  "sample,measurement,raw_value,dilution,unit",
  "4.1,OD600,0.42,1,AU",
  "4.2,OD600,0.58,2,AU",
  "4.10,OD600,0.91,2,AU",
  "",
].join("\n");

async function main() {
  const { data: profiles } = await admin.from("profiles").select("id, name, role");
  const maya = profiles?.find((p) => p.role === "admin") ?? profiles?.[0];
  const arjun = profiles?.find((p) => p.name.includes("Arjun")) ?? maya;

  if (!maya) {
    throw new Error("Run `npm run seed` first so demo profiles exist.");
  }

  const { data: project, error: projErr } = await admin
    .from("projects")
    .upsert(
      {
        name: "Demo Fermentation Study",
        description: "Made-up screening project for Phase 1–6 demonstration",
        created_by: maya.id,
      },
      { onConflict: "name" }
    )
    .select("id")
    .single();
  if (projErr) throw projErr;

  const { data: exp, error: expErr } = await admin
    .from("experiments")
    .upsert(
      {
        project_id: project.id,
        code: "E002",
        name: "Synthetic Shake-Flask Growth & Glucose Demo",
        owner_id: maya.id,
        human_summary:
          "Made-up demo comparing Flask-A (control) vs Flask-B (supplemented). All values are synthetic.",
      },
      { onConflict: "code" }
    )
    .select("id")
    .single();
  if (expErr) throw expErr;

  const sampleSpecs = [
    { label: "4.1", vessel: "Flask-A", sampled_at: "2026-12-01T04:30:00Z" },
    { label: "4.2", vessel: "Flask-A", sampled_at: "2026-12-01T08:30:00Z" },
    { label: "4.10", vessel: "Flask-A", sampled_at: "2026-12-01T12:30:00Z" },
    { label: "B1", vessel: "Flask-B", sampled_at: "2026-12-01T04:30:00Z" },
    { label: "B2", vessel: "Flask-B", sampled_at: "2026-12-01T08:30:00Z" },
    { label: "B10", vessel: "Flask-B", sampled_at: "2026-12-01T12:30:00Z" },
    { label: "T_unknown", vessel: "Flask-B", sampled_at: null },
  ];

  const { error: sampErr } = await admin.from("samples").upsert(
    sampleSpecs.map((s) => ({
      experiment_id: exp.id,
      label: s.label,
      vessel: s.vessel,
      sampled_at: s.sampled_at,
      extra: { synthetic: true },
    })),
    { onConflict: "experiment_id,label" }
  );
  if (sampErr) throw sampErr;

  const { data: samples } = await admin
    .from("samples")
    .select("id, label")
    .eq("experiment_id", exp.id);
  const sampleId = new Map((samples ?? []).map((s) => [s.label, s.id]));

  const { data: measurements } = await admin
    .from("measurements")
    .select("id, name, unit");
  const measMap = new Map((measurements ?? []).map((m) => [m.name, m]));

  const od = measMap.get("OD600");
  const glc = measMap.get("Glucose");
  const ph = measMap.get("pH");

  if (!od || !glc || !ph) {
    throw new Error("Expected OD600, Glucose, and pH measurements. Run `npm run seed` first.");
  }

  // Ensure one made-up CSV source file exists in storage + uploads + suggestions
  const { data: existingUpload } = await admin
    .from("uploads")
    .select("id, path")
    .eq("experiment_id", exp.id)
    .eq("filename", SEED_FILENAME)
    .maybeSingle();

  let seedUploadId = existingUpload?.id ?? null;

  if (!seedUploadId) {
    const uploadId = crypto.randomUUID();
    const storagePath = `experiments/${exp.id}/${uploadId}/${SEED_FILENAME}`;
    const bytes = Buffer.from(SEED_CSV_CONTENT, "utf8");
    const sha256 = crypto.createHash("sha256").update(bytes).digest("hex");

    const { error: storErr } = await admin.storage
      .from("uploads")
      .upload(storagePath, bytes, { contentType: "text/csv", upsert: false });
    if (storErr) throw storErr;

    const { error: upErr } = await admin.from("uploads").insert({
      id: uploadId,
      experiment_id: exp.id,
      path: storagePath,
      filename: SEED_FILENAME,
      mime: "text/csv",
      sha256,
      size_bytes: bytes.byteLength,
      uploader_id: maya.id,
      state: "confirmed",
    });
    if (upErr) throw upErr;

    const linkedLabels = ["4.1", "4.2", "4.10"];
    const suggestionItems = [
      { label: "4.1", raw: 0.42, dil: 1, row: 2 },
      { label: "4.2", raw: 0.58, dil: 2, row: 3 },
      { label: "4.10", raw: 0.91, dil: 2, row: 4 },
    ].map((item) => ({
      rowIndex: item.row,
      sourceLocation: `Row ${item.row}`,
      extractedSampleLabel: item.label,
      extractedMeasurement: "OD600",
      rawValue: item.raw,
      valueText: null,
      dilution: item.dil,
      unit: "AU",
      note: "Synthetic Flask-A spectrophotometer CSV export",
      matched: true,
      proposedSampleId: sampleId.get(item.label) ?? null,
      proposedMeasurementId: od.id,
      warnings: [],
      decision: "confirm",
    }));

    const { error: sugErr } = await admin.from("suggestions").insert({
      upload_id: uploadId,
      model: "csv-deterministic",
      payload: {
        kind: "table",
        parser: "csv",
        headers: ["sample", "measurement", "raw_value", "dilution", "unit"],
        previewRows: linkedLabels.map((lbl, idx) => [
          lbl,
          "OD600",
          String(suggestionItems[idx].rawValue),
          String(suggestionItems[idx].dilution),
          "AU",
        ]),
        items: suggestionItems,
      },
    });
    if (sugErr) throw sugErr;

    seedUploadId = uploadId;
  }

  // Experiment-wide expectation for OD600 and Glucose (B2 Glucose intentionally left missing!)
  for (const mId of [od.id, glc.id]) {
    const { data: existingExp } = await admin
      .from("expectations")
      .select("id")
      .eq("experiment_id", exp.id)
      .is("sample_id", null)
      .eq("measurement_id", mId)
      .maybeSingle();

    if (!existingExp) {
      await admin.from("expectations").insert({
        experiment_id: exp.id,
        sample_id: null,
        measurement_id: mId,
        needed: true,
        contact_id: arjun?.id ?? maya.id,
      });
    }
  }

  // Insert primary confirmed demo results if none exist yet for E002
  const linkedSampleLabels = new Set(["4.1", "4.2", "4.10"]);
  const { data: existingResults } = await admin
    .from("results")
    .select("id, sample_id, measurement_id, upload_id")
    .in("sample_id", Array.from(sampleId.values()));

  if (!existingResults || existingResults.length === 0) {
    const rows = [
      { label: "4.1", m: od, raw: 0.42, dil: 1, flagged: false, uploadId: seedUploadId },
      { label: "4.2", m: od, raw: 0.58, dil: 2, flagged: false, uploadId: seedUploadId },
      { label: "4.10", m: od, raw: 0.91, dil: 2, flagged: false, uploadId: seedUploadId },
      { label: "B1", m: od, raw: 0.45, dil: 1, flagged: false, uploadId: null },
      { label: "B2", m: od, raw: 0.72, dil: 2, flagged: false, uploadId: null },
      { label: "B10", m: od, raw: 1.08, dil: 2, flagged: false, uploadId: null },
      { label: "4.1", m: glc, raw: 20.0, dil: 1, flagged: false, uploadId: null },
      { label: "4.2", m: glc, raw: 15.2, dil: 1, flagged: false, uploadId: null },
      { label: "4.10", m: glc, raw: 9.8, dil: 1, flagged: false, uploadId: null },
      { label: "B1", m: glc, raw: 20.2, dil: 1, flagged: false, uploadId: null },
      // B2 Glucose intentionally omitted -> appears as Missing gap + gap in chart!
      { label: "B10", m: glc, raw: 5.4, dil: 1, flagged: true, uploadId: null },
      { label: "4.1", m: ph, raw: 6.8, dil: 1, flagged: false, uploadId: null },
      { label: "B1", m: ph, raw: 6.9, dil: 1, flagged: false, uploadId: null },
    ];

    const { error: resErr } = await admin.from("results").insert(
      rows.map((r) => ({
        sample_id: sampleId.get(r.label),
        measurement_id: r.m.id,
        raw_value: r.raw,
        dilution: r.dil,
        value: r.raw * r.dil,
        unit: r.m.unit,
        upload_id: r.uploadId,
        is_primary: true,
        flagged: r.flagged,
        extra: { synthetic: true },
        created_by: maya.id,
      }))
    );
    if (resErr) throw resErr;
  } else if (seedUploadId) {
    // Link existing Flask-A OD600 synthetic results cleanly if they pre-date the seed file
    const linkedIds = Array.from(linkedSampleLabels)
      .map((lbl) => sampleId.get(lbl))
      .filter((v): v is string => Boolean(v));
    if (linkedIds.length > 0) {
      await admin
        .from("results")
        .update({ upload_id: seedUploadId })
        .in("sample_id", linkedIds)
        .eq("measurement_id", od.id)
        .is("upload_id", null);
    }
  }

  const { data: existingComments } = await admin
    .from("comments")
    .select("id")
    .eq("experiment_id", exp.id)
    .limit(1);

  if (!existingComments || existingComments.length === 0) {
    await admin.from("comments").insert([
      {
        experiment_id: exp.id,
        author_id: arjun?.id ?? maya.id,
        body: "Synthetic note: B2 glucose assay pending re-run at 2x dilution.",
      },
    ]);
  }

  console.log(`Synthetic demo experiment E002 ready (source file ${SEED_FILENAME} linked).`);
}

main().catch((err) => {
  console.error("Demo seed failed:", err);
  process.exit(1);
});
