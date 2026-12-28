"use server";

import { requireSession } from "./projects";

export async function createExperimentStub() {
  await requireSession();
  throw new Error("Implemented in Phase 2.");
}
