import { afterEach, describe, expect, it } from "vitest";
import { getLiveTestDbConfig } from "../fixtures/live-db";

describe("Live test database safety gate", () => {
  const savedEnv = {
    TEST_SUPABASE_URL: process.env.TEST_SUPABASE_URL,
    TEST_SUPABASE_ANON_KEY: process.env.TEST_SUPABASE_ANON_KEY,
    TEST_SUPABASE_SERVICE_ROLE_KEY: process.env.TEST_SUPABASE_SERVICE_ROLE_KEY,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  };

  afterEach(() => {
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  it("never falls back to .env.local app Supabase keys when TEST_SUPABASE_* vars are unset", () => {
    delete process.env.TEST_SUPABASE_URL;
    delete process.env.TEST_SUPABASE_ANON_KEY;
    delete process.env.TEST_SUPABASE_SERVICE_ROLE_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://app.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "app-anon";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "app-service";

    expect(getLiveTestDbConfig()).toBeNull();

    process.env.TEST_SUPABASE_URL = "https://test.supabase.co";
    process.env.TEST_SUPABASE_ANON_KEY = "test-anon";
    process.env.TEST_SUPABASE_SERVICE_ROLE_KEY = "test-service";

    expect(getLiveTestDbConfig()).toEqual({
      url: "https://test.supabase.co",
      anonKey: "test-anon",
      serviceRoleKey: "test-service",
    });
  });
});
