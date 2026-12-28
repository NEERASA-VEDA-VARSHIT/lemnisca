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

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceRoleKey) {
  console.error(
    "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local."
  );
  process.exit(1);
}

const admin = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

interface SeedUserSpec {
  email: string;
  name: string;
  role: "admin" | "member";
}

const SEED_USERS: SeedUserSpec[] = [
  { email: "maya.admin@demo.lab.local", name: "Maya Admin", role: "admin" },
  { email: "arjun.member@demo.lab.local", name: "Arjun Member", role: "member" },
  { email: "priya.member@demo.lab.local", name: "Priya Member", role: "member" },
];

async function ensureUser(spec: SeedUserSpec): Promise<string> {
  const { data: listData, error: listErr } = await admin.auth.admin.listUsers({
    page: 1,
    perPage: 200,
  });
  if (listErr) throw listErr;

  const existing = listData.users.find(
    (u) => u.email?.toLowerCase() === spec.email.toLowerCase()
  );

  let userId: string;
  if (existing) {
    userId = existing.id;
  } else {
    // Never store passwords in git; use runtime random secret unless local env supplies one.
    const password =
      process.env.SEED_USER_PASSWORD ||
      crypto.randomBytes(24).toString("base64url");

    const { data: created, error: createErr } =
      await admin.auth.admin.createUser({
        email: spec.email,
        password,
        email_confirm: true,
        user_metadata: { name: spec.name },
      });
    if (createErr) throw createErr;
    userId = created.user.id;
  }

  const { error: profileErr } = await admin.from("profiles").upsert(
    {
      id: userId,
      name: spec.name,
      role: spec.role,
    },
    { onConflict: "id" }
  );
  if (profileErr) throw profileErr;

  return userId;
}

async function main() {
  console.log("Seeding made-up users via Supabase Admin API...");
  const userIds: Record<string, string> = {};
  for (const spec of SEED_USERS) {
    userIds[spec.email] = await ensureUser(spec);
  }

  const ownerId = userIds["maya.admin@demo.lab.local"];
  const memberId = userIds["arjun.member@demo.lab.local"];

  console.log("Seeding made-up project, experiment, samples, and measurements...");
  const { data: project, error: projErr } = await admin
    .from("projects")
    .upsert(
      {
        name: "Demo Fermentation Study",
        description: "Made-up screening project for Phase 1",
        created_by: ownerId,
      },
      { onConflict: "name" }
    )
    .select("id")
    .single();
  if (projErr) throw projErr;

  const { data: experiment, error: expErr } = await admin
    .from("experiments")
    .upsert(
      {
        project_id: project.id,
        code: "E001",
        name: "Demo Shake Flask Batch 1",
        owner_id: ownerId,
        human_summary: "Baseline made-up shake flask run.",
      },
      { onConflict: "code" }
    )
    .select("id")
    .single();
  if (expErr) throw expErr;

  const sampleRows = [
    {
      experiment_id: experiment.id,
      label: "4.1",
      vessel: "Flask-A",
      sampled_at: "2026-12-01T04:30:00Z",
      extra: { note: "early point" },
    },
    {
      experiment_id: experiment.id,
      label: "4.10",
      vessel: "Flask-A",
      sampled_at: "2026-12-01T10:30:00Z",
      extra: { note: "later point; distinct from 4.1" },
    },
    {
      experiment_id: experiment.id,
      label: "T_unknown",
      vessel: "Flask-B",
      sampled_at: null,
      extra: { note: "sampled_at intentionally null" },
    },
  ];

  const { error: sampleErr } = await admin
    .from("samples")
    .upsert(sampleRows, { onConflict: "experiment_id,label" });
  if (sampleErr) throw sampleErr;

  const measurementRows = [
    {
      name: "OD600",
      unit: "AU",
      aliases: ["OD", "Optical Density"],
      contact_id: memberId,
      due_hours: 24,
    },
    {
      name: "Glucose",
      unit: "g/L",
      aliases: ["Glc", "D-Glucose"],
      contact_id: ownerId,
      due_hours: 48,
    },
    {
      name: "pH",
      unit: "pH",
      aliases: ["acidity"],
      contact_id: memberId,
      due_hours: 24,
    },
  ];

  const { error: measErr } = await admin
    .from("measurements")
    .upsert(measurementRows, { onConflict: "name" });
  if (measErr) throw measErr;

  console.log("Seed complete (3 users, 1 project, 1 experiment, 3 samples, 3 measurements).");
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
