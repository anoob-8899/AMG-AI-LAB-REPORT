import { NextRequest, NextResponse } from "next/server";
import { AuthError, requireStaffRole, STAFF_ROLES } from "@/lib/auth";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { loadReportByIdFromDb, persistAiExplanationsInDb } from "@/lib/supabase/repository";
import { generateReportExplanation } from "@/lib/ai-engine";
import { EnvConfigError, getServerEnv, sanitizeErrorMessage } from "@/lib/env";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireStaffRole(STAFF_ROLES);
    const { id: reportId } = await context.params;
    const supabase = await createServerSupabaseClient();

    const report = await loadReportByIdFromDb(supabase, reportId);
    if (!report) {
      return NextResponse.json({ error: "Report not found." }, { status: 404 });
    }

    // MANDATORY SAFETY GATE: Prevent AI explanation generation until staff verification is completed
    const unverifiedTests = report.tests.filter((t) => !t.verifiedByStaff);
    if (report.tests.length === 0 || unverifiedTests.length > 0) {
      return NextResponse.json(
        {
          error: `Extraction verification required: ${unverifiedTests.length} test marker(s) have not been verified by staff yet.`,
          code: "VERIFICATION_REQUIRED",
        },
        { status: 409 }
      );
    }

    if (report.patientIdentityVerified === false) {
      return NextResponse.json(
        {
          error:
            "Patient identity verification required: confirm that the extracted PDF patient details match the selected patient record before generating AI explanations.",
          code: "PATIENT_IDENTITY_UNVERIFIED",
        },
        { status: 409 }
      );
    }

    if (
      report.status === "Uploaded" ||
      report.status === "Extracting" ||
      report.status === "Verification Required"
    ) {
      return NextResponse.json(
        {
          error: `Report status is "${report.status}". Complete extraction verification before generating AI explanations.`,
          code: "VERIFICATION_REQUIRED",
        },
        { status: 409 }
      );
    }

    const result = await generateReportExplanation(report);
    const env = getServerEnv();

    const fallbackModel =
      env.AI_PROVIDER === "gemini" ? env.GEMINI_MODEL : env.OPENAI_MODEL;

    await persistAiExplanationsInDb(supabase, {
      reportId,
      summary: result.data.summary,
      tests: result.data.tests,
      aiMode: result.mode,
      modelName: result.usage?.model || fallbackModel,
      actorUserId: actor.userId,
      actorRole: actor.roles[0] || "laboratory_staff",
    });

    const updatedReport = await loadReportByIdFromDb(supabase, reportId);
    return NextResponse.json({
      report: updatedReport,
      mode: result.mode,
      provider: result.provider,
      usage: result.usage,
    });
  } catch (err) {
    const status =
      err instanceof AuthError ? err.statusCode : err instanceof EnvConfigError ? err.statusCode : 500;
    return NextResponse.json(
      { error: sanitizeErrorMessage(err, "Unable to generate AI explanation.") },
      { status }
    );
  }
}
