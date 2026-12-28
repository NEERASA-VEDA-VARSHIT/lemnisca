"use server";

import { requireSession } from "./projects";

export async function generateSummaryStub() {
  await requireSession();
  throw new Error("Implemented in Phase 6.");
}
