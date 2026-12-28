import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { ALL_TABLES, MADE_UP_SAMPLES } from "../fixtures/phase1";
import { finalValue } from "@/lib/domain/dilution";
import { isAiEnabled } from "@/lib/ai/client";

function loadLocalEnv() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (fs.existsSync(envPath) && typeof process.loadEnvFile === "function") {
    process.loadEnvFile(envPath);
  }
}

loadLocalEnv();

describe("Phase 1 schema, security, and offline-AI invariants", () => {
  it("migration enables RLS on every table and blocks members from changing their own role", () => {
    const sql = fs.readFileSync(
      path.resolve(process.cwd(), "supabase/migrations/001_initial.sql"),
      "utf8"
    );

    for (const table of ALL_TABLES) {
      expect(sql).toContain(`alter table ${table} enable row level security;`);
    }

    expect(sql).toContain("role = public.my_role()");
    expect(sql).toContain("create policy audit_log_select");
    expect(sql).not.toContain("create policy audit_log_insert");
    expect(sql).not.toContain("create policy uploads_delete");
  });

  it("treats sample labels as distinct text ('4.1' !== '4.10') and computes dilution", () => {
    expect(MADE_UP_SAMPLES[0].label).not.toBe(MADE_UP_SAMPLES[1].label);
    expect(finalValue(1.5, 10)).toBe(15);
    expect(finalValue(null, 10)).toBeNull();
  });

  it("keeps AI disabled when AI_ENABLED=false", () => {
    const prev = process.env.AI_ENABLED;
    process.env.AI_ENABLED = "false";
    expect(isAiEnabled()).toBe(false);
    process.env.AI_ENABLED = prev;
  });

  it(
    "signed-out anon client sees 0 rows across all tables on hosted Supabase",
    async () => {
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

      if (!url || !anonKey) {
        throw new Error(
          "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY for live Phase 1 check"
        );
      }

      const anon = createClient(url, anonKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });

      const results = await Promise.all(
        ALL_TABLES.map(async (table) => {
          const { data, error } = await anon.from(table).select("*").limit(5);
          return { table, data, error };
        })
      );

      for (const { table, data, error } of results) {
        expect(
          error,
          `Table ${table} returned error (${error?.code ?? ""}: ${error?.message ?? ""}) — ensure 001_initial.sql is applied`
        ).toBeNull();
        expect(data, `Table ${table} leaked rows to anon`).toEqual([]);
      }
    },
    20000
  );
});
