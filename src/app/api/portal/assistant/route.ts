import { NextRequest, NextResponse } from "next/server";
import { LabReport } from "@/types/lab";
import { answerPatientQuestion } from "@/lib/ai-engine";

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
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Assistant error" },
      { status: 500 }
    );
  }
}
