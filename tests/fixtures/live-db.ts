import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export interface LiveTestDbConfig {
  url: string;
  anonKey: string;
  serviceRoleKey: string;
}

const SKIP_MESSAGE =
  "Skipping live Supabase DB tests: set TEST_SUPABASE_URL, TEST_SUPABASE_ANON_KEY, and TEST_SUPABASE_SERVICE_ROLE_KEY (never using .env.local app keys).";

let printedSkipNotice = false;

export function getLiveTestDbConfig(): LiveTestDbConfig | null {
  const url = process.env.TEST_SUPABASE_URL?.trim();
  const anonKey = process.env.TEST_SUPABASE_ANON_KEY?.trim();
  const serviceRoleKey = process.env.TEST_SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!url || !anonKey || !serviceRoleKey) {
    if (!printedSkipNotice) {
      printedSkipNotice = true;
      console.info(`[live-db] ${SKIP_MESSAGE}`);
    }
    return null;
  }

  return { url, anonKey, serviceRoleKey };
}

export function createLiveTestClients(): {
  url: string;
  anonKey: string;
  anon: SupabaseClient;
  admin: SupabaseClient;
} {
  const cfg = getLiveTestDbConfig();
  if (!cfg) {
    throw new Error(SKIP_MESSAGE);
  }

  const anon = createClient(cfg.url, cfg.anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const admin = createClient(cfg.url, cfg.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  return { url: cfg.url, anonKey: cfg.anonKey, anon, admin };
}

export async function signInLiveTestUser(email: string): Promise<{
  client: SupabaseClient;
  admin: SupabaseClient;
  userId: string;
}> {
  const { url, anonKey, admin } = createLiveTestClients();

  const { data: linkData, error: linkErr } =
    await admin.auth.admin.generateLink({
      type: "magiclink",
      email,
    });
  if (linkErr || !linkData.properties?.hashed_token) {
    throw linkErr ?? new Error(`Could not generate magiclink for ${email}`);
  }

  const client = createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: verifyData, error: verifyErr } = await client.auth.verifyOtp({
    token_hash: linkData.properties.hashed_token,
    type: "magiclink",
  });
  if (verifyErr || !verifyData.user) {
    throw verifyErr ?? new Error(`Could not verify magiclink for ${email}`);
  }

  return { client, admin, userId: verifyData.user.id };
}
