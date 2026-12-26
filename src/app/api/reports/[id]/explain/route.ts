import { NextRequest, NextResponse } from "next/server";
import { AuthError, requireStaffRole, STAFF_ROLES, REVIEWER_ROLES } from "@/lib/auth";
import { z } from "zod";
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
    const unverifiedTests = report.tests.filter((t) => !t.verifiedByStaff || t.unreadableFlag || t.needsVerification || !t.resultValue.trim());
    if (report.tests.length === 0 || unverifiedTests.length > 0) {
      return NextResponse.json(
        {
          error: `Extraction verification required: ${unverifiedTests.length} test marker(s) have not been verified by staff yet.`,
          code: "VERIFICATION_REQUIRED",
        },
        { status: 409 }
      );
    }

    if (!report.patientIdentityVerified) {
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
      !["Verified", "Awaiting Review"].includes(report.status)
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
      revision: report.reviewRevision!,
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

const draftEdit = z.union([
  z.object({ revision: z.string().uuid(), summary: z.string().trim().min(1).max(800) }).strict(),
  z.object({ revision: z.string().uuid(), testId: z.string().uuid(),
    whatValueMeans: z.string().trim().min(1).max(600),
    doctorDiscussion: z.string().trim().min(1).max(500) }).strict(),
]);

export async function PATCH(req: NextRequest, context: {params: Promise<{id:string}>}) {
  try {
    const actor = await requireStaffRole(REVIEWER_ROLES);
    const {id} = await context.params;
    const parsed = draftEdit.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({error:"Invalid reviewer edit."},{status:400});
    const edit = parsed.data;
    const db = await createServerSupabaseClient();
    const report = await loadReportByIdFromDb(db,id);
    if (!report || report.reviewRevision !== edit.revision || !report.aiSummary ||
        report.tests.some(t => !t.explanation) ||
        ("testId" in edit && !report.tests.some(t => t.id === edit.testId))) {
      return NextResponse.json({error:"Reload the current review draft."},{status:409});
    }
    await persistAiExplanationsInDb(db,{
      reportId:id, revision:edit.revision, summary:"summary" in edit ? edit.summary : report.aiSummary,
      tests:report.tests.map(t => ({...t.explanation!,testId:t.id,
        ...("testId" in edit && t.id === edit.testId ? {whatValueMeans:edit.whatValueMeans,
          doctorDiscussion:edit.doctorDiscussion,editedByReviewer:true} : {})})),
      aiMode:report.aiMode ?? "live", modelName:"reviewer edit",actorUserId:actor.userId,actorRole:actor.roles[0],
    });
    return NextResponse.json({report:await loadReportByIdFromDb(db,id)});
  } catch (err) {
    return NextResponse.json({error:"Unable to save reviewer edit."},{status:err instanceof AuthError ? err.statusCode : 409});
  }
}
