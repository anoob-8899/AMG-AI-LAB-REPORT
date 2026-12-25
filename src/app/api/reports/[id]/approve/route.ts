import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { AuthError, requireStaffRole, REVIEWER_ROLES } from "@/lib/auth";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { loadReportByIdFromDb, recordReportApprovalInDb } from "@/lib/supabase/repository";
import { uploadExplainedReportPdf } from "@/lib/storage";
import { generateExplainedLabPdf } from "@/lib/pdf-generator";
import { DEFAULT_LAB_SETTINGS } from "@/lib/demo-data";
import { EnvConfigError, sanitizeErrorMessage } from "@/lib/env";

const ApprovalSchema = z.object({
  decision: z.enum(["approved", "correction_requested"]).default("approved"),
  reviewerNotes: z.string().max(1000).optional().default(""),
});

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
    const body = await req.json().catch(() => ({}));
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
      // Generate explained PDF and store in private Supabase Storage
      const reportForPdf = {
        ...report,
        reviewerName: actor.fullName,
        reviewerNotes: parsed.data.reviewerNotes,
        approvedAt: new Date().toISOString(),
        status: "Ready to Send" as const,
      };
      const pdfBytes = await generateExplainedLabPdf(reportForPdf, DEFAULT_LAB_SETTINGS);
      const uploaded = await uploadExplainedReportPdf(supabase, {
        patientId: report.patientId,
        reportId: report.id,
        reportCode: report.reportCode,
        buffer: Buffer.from(pdfBytes),
      });
      explainedStoragePath = uploaded.storagePath;
    }

    await recordReportApprovalInDb(supabase, {
      reportId,
      reviewerStaffProfileId: actor.staffProfileId,
      decision: parsed.data.decision,
      reviewerNotes: parsed.data.reviewerNotes,
      explainedStoragePath,
      actorUserId: actor.userId,
      actorRole: actor.roles.includes("laboratory_admin")
        ? "laboratory_admin"
        : "authorized_reviewer",
    });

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
