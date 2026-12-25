import { NextRequest, NextResponse } from "next/server";
import { LabReport, LabSettings } from "@/types/lab";
import { DEFAULT_LAB_SETTINGS } from "@/lib/demo-data";
import {
  generateExplainedLabPdf,
  generateOriginalLabPdf,
} from "@/lib/pdf-generator";
import {
  assertDemoDataIsolation,
  EnvConfigError,
  sanitizeErrorMessage,
} from "@/lib/env";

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

    assertDemoDataIsolation({
      isDemoData: body.report.isDemoData,
      context: "PDF generation",
    });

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
    const status = err instanceof EnvConfigError ? err.statusCode : 500;
    return NextResponse.json(
      { error: sanitizeErrorMessage(err, "PDF generation error") },
      { status }
    );
  }
}
