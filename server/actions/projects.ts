"use server";

import { getCurrentProfile } from "@/lib/db/queries";

export async function requireSession() {
  const session = await getCurrentProfile();
  if (!session) {
    throw new Error("Unauthorized: sign in required.");
  }
  return session;
}
