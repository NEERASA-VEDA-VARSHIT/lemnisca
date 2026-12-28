import { describe, expect, it } from "vitest";
import type {
  ExpectationRow,
  Measurement,
  Profile,
  ResultRow,
  Sample,
} from "@/lib/db/types";
import { contactFor } from "@/lib/domain/contact";
import { buildSheet } from "@/lib/domain/sheet";
import { cellStatus } from "@/lib/domain/status";

const PROFILES: Profile[] = [
  { id: "u-owner", name: "Owner Maya", role: "admin" },
  { id: "u-meas", name: "Meas Priya", role: "member" },
  { id: "u-exp", name: "Exp Arjun", role: "member" },
  { id: "u-cell", name: "Cell Neha", role: "member" },
];

const profilesById = new Map(PROFILES.map((p) => [p.id, p]));

const MEAS_OD: Measurement = {
  id: "m-od",
  name: "OD600",
  unit: "AU",
  aliases: [],
  contact_id: "u-meas",
  due_hours: 24,
};

const MEAS_NO_CONTACT: Measurement = {
  id: "m-ph",
  name: "pH",
  unit: "pH",
  aliases: [],
  contact_id: null,
  due_hours: 12,
};

function makeResult(overrides: Partial<ResultRow> = {}): ResultRow {
  return {
    id: "r-1",
    sample_id: "s-1",
    measurement_id: "m-od",
    raw_value: 0.42,
    dilution: 1,
    value: 0.42,
    value_text: null,
    unit: "AU",
    upload_id: null,
    is_primary: true,
    flagged: false,
    extra: {},
    created_by: "u-owner",
    created_at: "2026-12-01T12:00:00Z",
    ...overrides,
  };
}

describe("Phase 3 cellStatus rules", () => {
  const sampleTimed: Sample = {
    id: "s-1",
    experiment_id: "e-1",
    label: "4.10",
    vessel: "F1",
    sampled_at: "2026-12-01T06:00:00Z",
    extra: {},
  };

  const sampleUntimed: Sample = {
    id: "s-2",
    experiment_id: "e-1",
    label: "T_unknown",
    vessel: "F2",
    sampled_at: null,
    extra: {},
  };

  it("returns done when expected cell has non-flagged result", () => {
    expect(
      cellStatus({
        expectation: { needed: true },
        result: makeResult({ flagged: false }),
        sample: sampleTimed,
        measurement: MEAS_OD,
        now: "2026-12-03T00:00:00Z",
      })
    ).toBe("done");
  });

  it("returns flagged when result is flagged (precedence over done)", () => {
    expect(
      cellStatus({
        expectation: { needed: true },
        result: makeResult({ flagged: true }),
        sample: sampleTimed,
        measurement: MEAS_OD,
        now: "2026-12-01T07:00:00Z",
      })
    ).toBe("flagged");
  });

  it("returns pending when expected without sample time", () => {
    expect(
      cellStatus({
        expectation: { needed: true },
        result: null,
        sample: sampleUntimed,
        measurement: MEAS_OD,
        now: "2026-12-10T00:00:00Z",
      })
    ).toBe("pending");
  });

  it("returns pending before or at deadline, and missing strictly after deadline", () => {
    // sampled_at = 2026-12-01T06:00Z + 24h = 2026-12-02T06:00Z
    expect(
      cellStatus({
        expectation: { needed: true },
        result: null,
        sample: sampleTimed,
        measurement: MEAS_OD,
        now: "2026-12-02T06:00:00Z",
      })
    ).toBe("pending");

    expect(
      cellStatus({
        expectation: { needed: true },
        result: null,
        sample: sampleTimed,
        measurement: MEAS_OD,
        now: "2026-12-02T06:00:01Z",
      })
    ).toBe("missing");
  });

  it("returns blank when no expectation exists and not_needed when needed=false", () => {
    expect(
      cellStatus({
        expectation: null,
        result: null,
        sample: sampleTimed,
        measurement: MEAS_OD,
        now: "2026-12-10T00:00:00Z",
      })
    ).toBe("blank");

    expect(
      cellStatus({
        expectation: { needed: false },
        result: null,
        sample: sampleTimed,
        measurement: MEAS_OD,
        now: "2026-12-10T00:00:00Z",
      })
    ).toBe("not_needed");
  });
});

describe("Phase 3 contact resolution order", () => {
  it("follows cell > experiment > measurement default > experiment owner", () => {
    const cellSelected = contactFor({
      cellExpectation: { contact_id: "u-cell" },
      experimentExpectation: { contact_id: "u-exp" },
      measurement: MEAS_OD,
      experimentOwnerId: "u-owner",
      profilesById,
    });
    expect(cellSelected).toEqual({
      contactId: "u-cell",
      contactName: "Cell Neha",
      source: "cell",
    });

    const expSelected = contactFor({
      cellExpectation: { contact_id: null },
      experimentExpectation: { contact_id: "u-exp" },
      measurement: MEAS_OD,
      experimentOwnerId: "u-owner",
      profilesById,
    });
    expect(expSelected).toEqual({
      contactId: "u-exp",
      contactName: "Exp Arjun",
      source: "experiment",
    });

    const measSelected = contactFor({
      cellExpectation: null,
      experimentExpectation: { contact_id: null },
      measurement: MEAS_OD,
      experimentOwnerId: "u-owner",
      profilesById,
    });
    expect(measSelected).toEqual({
      contactId: "u-meas",
      contactName: "Meas Priya",
      source: "measurement",
    });

    const ownerSelected = contactFor({
      cellExpectation: null,
      experimentExpectation: null,
      measurement: MEAS_NO_CONTACT,
      experimentOwnerId: "u-owner",
      profilesById,
    });
    expect(ownerSelected).toEqual({
      contactId: "u-owner",
      contactName: "Owner Maya",
      source: "owner",
    });
  });
});

describe("Phase 3 buildSheet ordering, text labels, expectations override, and primary results", () => {
  it("sorts unknown sample time last, keeps '4.1' vs '4.10', overrides experiment expectations, and displays primary result", () => {
    const samples: Sample[] = [
      {
        id: "s-unknown",
        experiment_id: "e-1",
        label: "F2T1",
        vessel: "F2",
        sampled_at: null,
        extra: {},
      },
      {
        id: "s-410",
        experiment_id: "e-1",
        label: "4.10",
        vessel: "F1",
        sampled_at: "2026-12-01T12:00:00Z",
        extra: {},
      },
      {
        id: "s-41",
        experiment_id: "e-1",
        label: "4.1",
        vessel: "F1",
        sampled_at: "2026-12-01T06:00:00Z",
        extra: {},
      },
    ];

    const expectations: ExpectationRow[] = [
      {
        id: "ex-1",
        experiment_id: "e-1",
        sample_id: null,
        measurement_id: "m-od",
        needed: true,
        contact_id: "u-exp",
      },
      {
        id: "ex-2",
        experiment_id: "e-1",
        sample_id: "s-unknown",
        measurement_id: "m-od",
        needed: false,
        contact_id: null,
      },
    ];

    const results: ResultRow[] = [
      makeResult({
        id: "r-old",
        sample_id: "s-41",
        measurement_id: "m-od",
        raw_value: 0.31,
        value: 0.31,
        is_primary: false,
      }),
      makeResult({
        id: "r-primary",
        sample_id: "s-41",
        measurement_id: "m-od",
        raw_value: 0.42,
        value: 0.42,
        is_primary: true,
      }),
    ];

    const sheet = buildSheet({
      experiment: { id: "e-1", owner_id: "u-owner" },
      samples,
      measurements: [MEAS_OD, MEAS_NO_CONTACT],
      results,
      expectations,
      profiles: PROFILES,
      now: "2026-12-03T00:00:00Z",
    });

    // Ordering: 4.1 (06:00Z), 4.10 (12:00Z), F2T1 (null last)
    expect(sheet.rows.map((r) => r.sample.label)).toEqual(["4.1", "4.10", "F2T1"]);

    // 4.1 has multiple results; primary displayed
    const cell41 = sheet.rows[0].cells["m-od"];
    expect(cell41.status).toBe("done");
    expect(cell41.primaryResult?.id).toBe("r-primary");
    expect(cell41.allResults).toHaveLength(2);

    // 4.10 is past due_hours -> missing, contact = experiment expectation
    const cell410 = sheet.rows[1].cells["m-od"];
    expect(cell410.status).toBe("missing");
    expect(cell410.contact.contactId).toBe("u-exp");

    // F2T1 has sample-level override needed=false -> not_needed
    const cellUnknown = sheet.rows[2].cells["m-od"];
    expect(cellUnknown.status).toBe("not_needed");
    expect(cellUnknown.expectationScope).toBe("cell");

    // pH has no expectation -> blank
    expect(sheet.rows[0].cells["m-ph"].status).toBe("blank");
  });
});
