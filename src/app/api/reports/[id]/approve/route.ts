import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { AuthError, requireStaffRole, REVIEWER_ROLES } from "@/lib/auth";
import { createAdminSupabaseClient, createServerSupabaseClient } from "@/lib/supabase/server";
import { loadReportByIdFromDb } from "@/lib/supabase/repository";
import { uploadExplainedReportPdf } from "@/lib/storage";
import { generateExplainedLabPdf } from "@/lib/pdf-generator";
import { DEFAULT_LAB_SETTINGS } from "@/lib/demo-data";
import { EnvConfigError, sanitizeErrorMessage } from "@/lib/env";

const ApprovalSchema = z.object({
  revision: z.string().uuid(),
  explanationsReviewed: z.boolean(),
  decision: z.enum(["approved", "correction_requested"]),
  reviewerNotes: z.string().max(1000).optional().default(""),
}).strict().refine(v => v.decision === "approved" ? v.explanationsReviewed : !v.explanationsReviewed);

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    // STRICT SERVER-SIDE RBAC: only authorized_reviewer or laboratory_admin can approve
    const actor = await requireStaffRole(REVIEWER_ROLES);
    if (!actor.staffProfileId) {
      throw new AuthError(
        "Reviewer staff profile is required to approve reports.",
        403,
        "STAFF_PROFILE_MISSING"
      );
    }

    const { id: reportId } = await context.params;
    const raw = await req.text();
    let body: unknown;
    try {
      body = JSON.parse(raw);
      // Approval has a flat schema. Reject repeated JSON keys before parsing can hide them.
      const tokens = raw.matchAll(/("(?:\\.|[^"\\])*")\s*(:)?/g);
      const keys = [...tokens].filter(match => match[2]).map(match => JSON.parse(match[1]));
      if (new Set(keys).size !== keys.length) body = null;
    } catch {
      body = null;
    }
    const parsed = ApprovalSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid approval payload." }, { status: 400 });
    }

    const supabase = await createServerSupabaseClient();
    const report = await loadReportByIdFromDb(supabase, reportId);
    if (!report) {
      return NextResponse.json({ error: "Report not found." }, { status: 404 });
    }

    let explainedStoragePath: string | undefined;
    if (parsed.data.decision === "approved") {
      if (report.reviewRevision !== parsed.data.revision || report.status !== "Awaiting Review" ||
          !report.patientIdentityVerified || !report.aiSummary || !report.tests.length ||
          report.tests.some(t => !t.verifiedByStaff || t.needsVerification || t.unreadableFlag || !t.resultValue.trim() || !t.explanation)) {
        return NextResponse.json({ error: "Complete review of the current report revision." }, { status: 409 });
      }
      // Generate explained PDF and store in private Supabase Storage
      const reportForPdf = {
        ...report,
        reviewerName: actor.fullName,
        reviewerNotes: parsed.data.reviewerNotes,
        approvedAt: new Date().toISOString(),
        status: "Ready to Send" as const,
      };
      const pdfBytes = await generateExplainedLabPdf(reportForPdf, DEFAULT_LAB_SETTINGS);
      const uploaded = await uploadExplainedReportPdf(createAdminSupabaseClient(), {
        patientId: report.patientId,
        reportId: report.id,
        reportCode: parsed.data.revision,
        buffer: Buffer.from(pdfBytes),
      });
      explainedStoragePath = uploaded.storagePath;
    }

    const { error } = await supabase.rpc("decide_report", {
      p_report: reportId, p_revision: parsed.data.revision, p_decision: parsed.data.decision,
      p_reviewed: parsed.data.explanationsReviewed, p_notes: parsed.data.reviewerNotes,
      p_path: explainedStoragePath ?? null,
    });
    if (error) {
      if (explainedStoragePath) {
        // A lost RPC response may follow a committed release. Never remove its artifact.
        const {data} = await supabase.from("laboratory_reports").select("explained_storage_path").eq("id", reportId).single();
        if (data && data.explained_storage_path !== explainedStoragePath) {
          await createAdminSupabaseClient().storage.from("lab-reports").remove([explainedStoragePath]);
        }
      }
      return NextResponse.json({error: "Review is stale or incomplete."}, {status:409});
    }

    const updatedReport = await loadReportByIdFromDb(supabase, reportId);
    return NextResponse.json({
      report: updatedReport,
      explainedStoragePath: explainedStoragePath ?? null,
    });
  } catch (err) {
    const status =
      err instanceof AuthError ? err.statusCode : err instanceof EnvConfigError ? err.statusCode : 500;
    return NextResponse.json(
      { error: sanitizeErrorMessage(err, "Unable to process report approval.") },
      { status }
    );
  }
}
