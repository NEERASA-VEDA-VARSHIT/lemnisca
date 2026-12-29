import { describe, expect, it } from "vitest";
import type { AuditLogRow } from "@/lib/db/types";
import {
  formatActivityEvent,
  type ActivityFormatContext,
} from "@/lib/domain/activity";

const UUID_PATTERN =
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i;

const CTX: ActivityFormatContext = {
  profiles: [
    { id: "11111111-1111-4111-8111-111111111111", name: "Maya Admin" },
    { id: "22222222-2222-4222-8222-222222222222", name: "Arjun Member" },
    { id: "33333333-3333-4333-8333-333333333333", name: "Priya Member" },
  ],
  projects: [
    { id: "44444444-4444-4444-8444-444444444444", name: "Demo Fermentation Study" },
  ],
  experiments: [
    {
      id: "55555555-5555-4555-8555-555555555555",
      code: "E002",
      name: "Shake-Flask Demo",
    },
  ],
  samples: [
    {
      id: "66666666-6666-4666-8666-666666666661",
      label: "4.1",
      experiment_id: "55555555-5555-4555-8555-555555555555",
    },
    {
      id: "66666666-6666-4666-8666-666666666662",
      label: "B10",
      experiment_id: "55555555-5555-4555-8555-555555555555",
    },
  ],
  measurements: [
    { id: "77777777-7777-4777-8777-777777777771", name: "OD600", unit: "AU" },
    { id: "77777777-7777-4777-8777-777777777772", name: "Glucose", unit: "g/L" },
  ],
  uploads: [
    {
      id: "88888888-8888-4888-8888-888888888881",
      filename: "flask-a.csv",
      experiment_id: "55555555-5555-4555-8555-555555555555",
    },
  ],
};

function assertCleanLanguage(text: string | null) {
  if (!text) return;
  expect(text).not.toMatch(UUID_PATTERN);
  expect(text).not.toMatch(/\b(INSERT|UPDATE|DELETE)\b/);
  expect(text).not.toMatch(
    /\b(audit_log|expectations|measurements|uploads|results|samples)\b/
  );
  expect(text).not.toContain("{");
  expect(text).not.toContain("}");
}

describe("Plain-language activity formatter", () => {
  it("formats result inserts, flags, value updates, and upload inserts cleanly", () => {
    const addedResult: AuditLogRow = {
      id: 1,
      table_name: "results",
      record_id: "99999999-9999-4999-8999-999999999991",
      old: null,
      new: {
        sample_id: "66666666-6666-4666-8666-666666666661",
        measurement_id: "77777777-7777-4777-8777-777777777771",
        value: 0.42,
        unit: "AU",
      },
      user_id: "11111111-1111-4111-8111-111111111111",
      at: "2026-12-29T04:30:00Z",
    };
    const f1 = formatActivityEvent(addedResult, CTX);
    expect(f1.sentence).toBe("Maya added OD600 = 0.42 AU for sample 4.1");
    expect(f1.dayKey).toBe("2026-12-29");
    expect(f1.timeLabel).toBe("10:00 IST");
    assertCleanLanguage(f1.sentence);

    const flaggedResult: AuditLogRow = {
      id: 2,
      table_name: "results",
      record_id: "99999999-9999-4999-8999-999999999992",
      old: {
        sample_id: "66666666-6666-4666-8666-666666666662",
        measurement_id: "77777777-7777-4777-8777-777777777772",
        value: 5.4,
        unit: "g/L",
        flagged: false,
      },
      new: {
        sample_id: "66666666-6666-4666-8666-666666666662",
        measurement_id: "77777777-7777-4777-8777-777777777772",
        value: 5.4,
        unit: "g/L",
        flagged: true,
      },
      user_id: "22222222-2222-4222-8222-222222222222",
      at: "2026-12-29T04:35:00Z",
    };
    const f2 = formatActivityEvent(flaggedResult, CTX);
    expect(f2.sentence).toBe("Arjun flagged Glucose for sample B10");
    expect(f2.changeSummary).toBe("Unflagged → Flagged");
    assertCleanLanguage(f2.sentence);
    assertCleanLanguage(f2.changeSummary);

    const uploadedFile: AuditLogRow = {
      id: 3,
      table_name: "uploads",
      record_id: "88888888-8888-4888-8888-888888888881",
      old: null,
      new: {
        experiment_id: "55555555-5555-4555-8555-555555555555",
        filename: "flask-a.csv",
        state: "confirmed",
      },
      user_id: "33333333-3333-4333-8333-333333333333",
      at: "2026-12-29T04:40:00Z",
    };
    const f3 = formatActivityEvent(uploadedFile, CTX);
    expect(f3.sentence).toBe("Priya uploaded flask-a.csv");
    assertCleanLanguage(f3.sentence);
  });

  it("shows old and new values on edits and uses System only when user_id is null", () => {
    const editedValue: AuditLogRow = {
      id: 4,
      table_name: "results",
      record_id: "99999999-9999-4999-8999-999999999993",
      old: {
        sample_id: "66666666-6666-4666-8666-666666666661",
        measurement_id: "77777777-7777-4777-8777-777777777771",
        value: 0.42,
        unit: "AU",
        flagged: false,
      },
      new: {
        sample_id: "66666666-6666-4666-8666-666666666661",
        measurement_id: "77777777-7777-4777-8777-777777777771",
        value: 0.84,
        unit: "AU",
        flagged: false,
      },
      user_id: null,
      at: "2026-12-29T05:00:00Z",
    };

    const res = formatActivityEvent(editedValue, CTX);
    expect(res.actor).toBe("System");
    expect(res.sentence).toBe("System updated OD600 for sample 4.1");
    expect(res.changeSummary).toBe("0.42 AU → 0.84 AU");
    assertCleanLanguage(res.sentence);
    assertCleanLanguage(res.changeSummary);

    // Unknown non-null user must NOT say System
    const unknownUser = formatActivityEvent(
      { ...editedValue, user_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" },
      CTX
    );
    expect(unknownUser.actor).toBe("A team member");
    expect(unknownUser.sentence).not.toContain("System");
    assertCleanLanguage(unknownUser.sentence);
  });

  it("formats expectation changes and measurement changes without UUIDs", () => {
    const expChange = formatActivityEvent(
      {
        id: 5,
        table_name: "expectations",
        record_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
        old: {
          experiment_id: "55555555-5555-4555-8555-555555555555",
          measurement_id: "77777777-7777-4777-8777-777777777772",
          sample_id: "66666666-6666-4666-8666-666666666662",
          needed: true,
          contact_id: "22222222-2222-4222-8222-222222222222",
        },
        new: {
          experiment_id: "55555555-5555-4555-8555-555555555555",
          measurement_id: "77777777-7777-4777-8777-777777777772",
          sample_id: "66666666-6666-4666-8666-666666666662",
          needed: false,
          contact_id: "33333333-3333-4333-8333-333333333333",
        },
        user_id: "11111111-1111-4111-8111-111111111111",
        at: "2026-12-29T05:10:00Z",
      },
      CTX
    );
    expect(expChange.sentence).toBe(
      "Maya marked Glucose as not needed for sample B10"
    );
    expect(expChange.changeSummary).toBe(
      "Expected → Not needed; Contact: Arjun → Priya"
    );
    assertCleanLanguage(expChange.sentence);
    assertCleanLanguage(expChange.changeSummary);
  });
});
