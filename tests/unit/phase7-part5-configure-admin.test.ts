import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  canChangeMeasurementUnit,
  normalizeMeasurementUnit,
} from "@/lib/domain/measurement-edit";

const mockState = vi.hoisted(() => ({
  role: "admin" as "admin" | "member",
  currentUnit: "g/L" as string | null,
  resultCount: 0,
  updateCalls: [] as Array<Record<string, unknown>>,
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("@/server/actions/projects", () => ({
  requireSession: vi.fn(async () => ({
    userId: "11111111-1111-4111-8111-111111111111",
    email: "user@demo.lab.local",
    profile: {
      id: "11111111-1111-4111-8111-111111111111",
      name: mockState.role === "admin" ? "Maya Admin" : "Arjun Member",
      role: mockState.role,
    },
  })),
}));

vi.mock("@/lib/db/client", () => ({
  createSupabaseServerClient: vi.fn(async () => ({
    from(table: string) {
      if (table === "measurements") {
        return {
          select() {
            return {
              eq() {
                return {
                  async maybeSingle() {
                    return {
                      data: {
                        id: "22222222-2222-4222-8222-222222222222",
                        unit: mockState.currentUnit,
                      },
                      error: null,
                    };
                  },
                };
              },
            };
          },
          update(payload: Record<string, unknown>) {
            mockState.updateCalls.push(payload);
            return {
              async eq() {
                return { error: null };
              },
            };
          },
        };
      }

      if (table === "results") {
        return {
          select() {
            return {
              async eq() {
                return { count: mockState.resultCount, error: null };
              },
            };
          },
        };
      }

      throw new Error(`Unexpected table ${table}`);
    },
  })),
}));

import { updateMeasurement } from "@/server/actions/admin";

describe("Part 5 measurement unit-change rules & server guards", () => {
  beforeEach(() => {
    mockState.role = "admin";
    mockState.currentUnit = "g/L";
    mockState.resultCount = 0;
    mockState.updateCalls = [];
  });

  it("validates unit normalization and blocks unit changes when results exist", () => {
    expect(normalizeMeasurementUnit("  g/L ")).toBe("g/L");
    expect(normalizeMeasurementUnit("   ")).toBeNull();
    expect(normalizeMeasurementUnit(null)).toBeNull();

    expect(
      canChangeMeasurementUnit({
        currentUnit: "g/L",
        nextUnit: " g/L ",
        existingResultCount: 5,
      })
    ).toEqual({ ok: true, unitChanged: false });

    expect(
      canChangeMeasurementUnit({
        currentUnit: null,
        nextUnit: "",
        existingResultCount: 5,
      })
    ).toEqual({ ok: true, unitChanged: false });

    const blocked = canChangeMeasurementUnit({
      currentUnit: "g/L",
      nextUnit: "mg/L",
      existingResultCount: 3,
    });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.error).toContain("does not convert");
    }

    expect(
      canChangeMeasurementUnit({
        currentUnit: "g/L",
        nextUnit: "mg/L",
        existingResultCount: 0,
      })
    ).toEqual({ ok: true, unitChanged: true });
  });

  it("enforces admin role and blocks unit change on the server inside updateMeasurement", async () => {
    const measId = "22222222-2222-4222-8222-222222222222";
    const contactId = "33333333-3333-4333-8333-333333333333";

    // 1. Non-admin rejected on server
    mockState.role = "member";
    await expect(
      updateMeasurement({
        id: measId,
        unit: "g/L",
        aliasesText: "Glc",
        contactId,
        dueHours: 24,
      })
    ).rejects.toThrow(/admin role required/i);
    expect(mockState.updateCalls).toHaveLength(0);

    // 2. Admin blocked from changing unit when results exist
    mockState.role = "admin";
    mockState.currentUnit = "g/L";
    mockState.resultCount = 4;
    const blockedRes = await updateMeasurement({
      id: measId,
      unit: "mg/L",
      aliasesText: "Glc, D-Glucose",
      contactId,
      dueHours: 48,
    });
    expect(blockedRes.ok).toBe(false);
    expect(blockedRes.error).toContain("does not convert");
    expect(mockState.updateCalls).toHaveLength(0);

    // 3. Admin allowed to edit aliases, contact, and due hours when unit is unchanged
    const sameUnitRes = await updateMeasurement({
      id: measId,
      unit: "g/L",
      aliasesText: "Glc, D-Glucose",
      contactId,
      dueHours: 36,
    });
    expect(sameUnitRes).toEqual({ ok: true });
    expect(mockState.updateCalls).toEqual([
      {
        unit: "g/L",
        aliases: ["Glc", "D-Glucose"],
        contact_id: contactId,
        due_hours: 36,
      },
    ]);

    // 4. Admin allowed to change unit when zero results use the measurement
    mockState.resultCount = 0;
    const unusedUnitRes = await updateMeasurement({
      id: measId,
      unit: "mmol/L",
      aliasesText: "",
      contactId: "",
      dueHours: 12,
    });
    expect(unusedUnitRes).toEqual({ ok: true });
    expect(mockState.updateCalls[1]).toEqual({
      unit: "mmol/L",
      aliases: [],
      contact_id: null,
      due_hours: 12,
    });
  });

  it("opens only Samples by default in Configure and replaces Toggle 24/48h in AdminPanel", () => {
    const setup = fs.readFileSync(
      path.resolve(process.cwd(), "components/experiments/experiment-setup.tsx"),
      "utf8"
    );
    expect(setup).toContain("useState(true)");
    expect(setup).toContain("useState(false)");
    expect(setup).toContain("defaultOpen={false}");
    expect(setup).toContain("Measurement reference");

    const expectations = fs.readFileSync(
      path.resolve(process.cwd(), "components/sheet/expectation-dialog.tsx"),
      "utf8"
    );
    expect(expectations).toContain("defaultOpen = false");

    const admin = fs.readFileSync(
      path.resolve(process.cwd(), "components/admin/admin-panel.tsx"),
      "utf8"
    );
    expect(admin).not.toContain("Toggle 24/48h");
    expect(admin).toContain("<Dialog");
    expect(admin).toContain(
      "Changing a unit does not convert existing measurement values."
    );
  });
});
