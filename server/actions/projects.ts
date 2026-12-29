"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/db/client";
import { getCurrentProfile } from "@/lib/db/queries";

export async function requireSession() {
  const session = await getCurrentProfile();
  if (!session) {
    throw new Error("Unauthorized: sign in required.");
  }
  return session;
}

const createProjectSchema = z.object({
  name: z.string().trim().min(1, "Project name is required").max(120),
  description: z.string().trim().max(500).optional(),
});

export async function createProject(input: {
  name: string;
  description?: string;
}): Promise<{ ok: boolean; id?: string; error?: string }> {
  const session = await requireSession();
  const parsed = createProjectSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("projects")
    .insert({
      name: parsed.data.name,
      description: parsed.data.description || null,
      created_by: session.userId,
    })
    .select("id")
    .single();

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/");
  revalidatePath("/projects");
  return { ok: true, id: data.id };
}
