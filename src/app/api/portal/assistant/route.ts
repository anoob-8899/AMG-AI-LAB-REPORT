import { NextRequest, NextResponse } from "next/server";
import { LabReport } from "@/types/lab";
import { answerPatientQuestion } from "@/lib/ai-engine";
import {
  assertDemoDataIsolation,
  EnvConfigError,
  sanitizeErrorMessage,
} from "@/lib/env";

const RELEASED_STATUSES = ["Approved", "Ready to Send", "Sent", "Delivered", "Viewed"];

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { question?: string; report?: LabReport };
    if (!body.question || !body.report) {
      return NextResponse.json(
        { error: "Question and authorized report context are required." },
        { status: 400 }
      );
    }

    assertDemoDataIsolation({
      isDemoData: body.report.isDemoData,
      context: "patient assistant",
    });

    // Never expose unapproved AI explanations to patients
    if (!RELEASED_STATUSES.includes(body.report.status)) {
      return NextResponse.json(
        { error: "Report has not been approved for patient access." },
        { status: 403 }
      );
    }

    const reply = answerPatientQuestion({
      question: body.question,
      report: body.report,
    });

    return NextResponse.json(reply);
  } catch (err) {
    const status = err instanceof EnvConfigError ? err.statusCode : 500;
    return NextResponse.json(
      { error: sanitizeErrorMessage(err, "Assistant error") },
      { status }
    );
  }
}
