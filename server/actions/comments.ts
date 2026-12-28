"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/db/client";
import { requireSession } from "./projects";

const addCommentSchema = z.object({
  experimentId: z.string().uuid(),
  resultId: z.string().uuid().optional().nullable().or(z.literal("")),
  body: z.string().trim().min(1, "Comment cannot be empty").max(2000),
});

export async function addComment(input: {
  experimentId: string;
  resultId?: string | null;
  body: string;
}): Promise<{ ok: boolean; error?: string }> {
  const session = await requireSession();
  const parsed = addCommentSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid comment",
    };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("comments").insert({
    experiment_id: parsed.data.experimentId,
    result_id: parsed.data.resultId || null,
    author_id: session.userId,
    body: parsed.data.body,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath(`/experiments/${parsed.data.experimentId}`);
  return { ok: true };
}

export async function deleteComment(input: {
  experimentId: string;
  commentId: string;
}): Promise<{ ok: boolean; error?: string }> {
  await requireSession();
  const parsed = z
    .object({
      experimentId: z.string().uuid(),
      commentId: z.string().uuid(),
    })
    .safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: "Invalid comment ID" };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("comments")
    .delete()
    .eq("id", parsed.data.commentId)
    .eq("experiment_id", parsed.data.experimentId);

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath(`/experiments/${parsed.data.experimentId}`);
  return { ok: true };
}
