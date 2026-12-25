import { NextRequest, NextResponse } from "next/server";
import { LabReport, LabSettings } from "@/types/lab";
import { DEFAULT_LAB_SETTINGS } from "@/lib/demo-data";
import {
  generateExplainedLabPdf,
  generateOriginalLabPdf,
} from "@/lib/pdf-generator";

export async function POST(req: NextRequest) {
  try {
    const kind = req.nextUrl.searchParams.get("kind") === "original" ? "original" : "explained";
    const body = (await req.json()) as {
      report?: LabReport;
      settings?: LabSettings;
    };

    if (!body.report) {
      return NextResponse.json({ error: "Report payload required." }, { status: 400 });
    }

    const settings = body.settings || DEFAULT_LAB_SETTINGS;
    const pdfBytes =
      kind === "original"
        ? await generateOriginalLabPdf(body.report, settings)
        : await generateExplainedLabPdf(body.report, settings);

    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${
          kind === "original"
            ? body.report.originalFileName
            : `${body.report.reportCode}_AMG_Explained.pdf`
        }"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "PDF generation error" },
      { status: 500 }
    );
  }
}
