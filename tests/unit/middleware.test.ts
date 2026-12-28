import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: {
      getUser: async () => ({ data: { user: null } }),
    },
  }),
}));

import { middleware } from "@/middleware";

describe("Phase 1 route guard", () => {
  it("redirects signed-out users from protected routes to /login", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";

    for (const route of ["/projects", "/experiments/123", "/review/456", "/admin"]) {
      const req = new NextRequest(`http://localhost:3000${route}`);
      const res = await middleware(req);
      expect(res.status).toBe(307);
      expect(res.headers.get("location")).toContain("/login");
    }
  });

  it("returns 401 for signed-out API requests", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";

    const req = new NextRequest("http://localhost:3000/api/experiments/123/export");
    const res = await middleware(req);
    expect(res.status).toBe(401);
  });
});
