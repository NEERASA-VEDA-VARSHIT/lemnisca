import type { ExpectationRow, Measurement, Profile } from "@/lib/db/types";

export type ContactSource = "cell" | "experiment" | "measurement" | "owner" | null;

export interface ResolvedContact {
  contactId: string | null;
  contactName: string | null;
  source: ContactSource;
}

export interface ContactResolutionInput {
  cellExpectation?: Pick<ExpectationRow, "contact_id"> | null;
  experimentExpectation?: Pick<ExpectationRow, "contact_id"> | null;
  measurement?: Pick<Measurement, "contact_id"> | null;
  experimentOwnerId?: string | null;
  profilesById?: Map<string, Pick<Profile, "id" | "name">>;
}

/**
 * Contact resolution order:
 * 1. Cell-level expectation contact
 * 2. Experiment-level expectation contact
 * 3. Measurement default contact
 * 4. Experiment owner
 */
export function contactFor({
  cellExpectation,
  experimentExpectation,
  measurement,
  experimentOwnerId,
  profilesById,
}: ContactResolutionInput): ResolvedContact {
  const candidates: Array<{ id: string | null | undefined; source: Exclude<ContactSource, null> }> = [
    { id: cellExpectation?.contact_id, source: "cell" },
    { id: experimentExpectation?.contact_id, source: "experiment" },
    { id: measurement?.contact_id, source: "measurement" },
    { id: experimentOwnerId, source: "owner" },
  ];

  for (const candidate of candidates) {
    if (candidate.id) {
      const profile = profilesById?.get(candidate.id);
      return {
        contactId: candidate.id,
        contactName: profile?.name ?? null,
        source: candidate.source,
      };
    }
  }

  return {
    contactId: null,
    contactName: null,
    source: null,
  };
}
