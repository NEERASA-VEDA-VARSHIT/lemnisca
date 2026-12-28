"use server";

import { requireSession } from "./projects";

export async function requireAdmin() {
  const session = await requireSession();
  if (session.profile?.role !== "admin") {
    throw new Error("Forbidden: admin role required.");
  }
  return session;
}
