import { NextResponse } from "next/server";
import { getCurrentProfile } from "@/lib/db/queries";

export async function GET() {
  const session = await getCurrentProfile();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json(
    { error: "Export is implemented in Phase 4." },
    { status: 501 }
  );
}
