import { NextResponse, type NextRequest } from "next/server";
import { getCurrentProfile, getExperimentDetail } from "@/lib/db/queries";
import { buildSheet } from "@/lib/domain/sheet";
import { exportExperimentCsv } from "@/lib/export/csv";
import { exportExperimentXlsx } from "@/lib/export/xlsx";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getCurrentProfile();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const format = request.nextUrl.searchParams.get("format") === "csv" ? "csv" : "xlsx";

  const { experiment, samples, measurements, results, expectations, profiles } =
    await getExperimentDetail(id);

  if (!experiment) {
    return NextResponse.json({ error: "Experiment not found" }, { status: 404 });
  }

  const sheet = buildSheet({
    experiment,
    samples,
    measurements,
    results,
    expectations,
    profiles,
    now: new Date(),
  });

  if (format === "csv") {
    const csv = exportExperimentCsv(experiment, sheet);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${experiment.code}-sheet.csv"`,
      },
    });
  }

  const origin = request.nextUrl.origin;
  const bytes = await exportExperimentXlsx({ experiment, sheet, origin });

  return new NextResponse(Buffer.from(bytes), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${experiment.code}-sheet.xlsx"`,
    },
  });
}
