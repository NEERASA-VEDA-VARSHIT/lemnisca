"use server";

import { requireSession } from "./projects";

export async function createUploadStub() {
  await requireSession();
  throw new Error("Implemented in Phase 4.");
}
