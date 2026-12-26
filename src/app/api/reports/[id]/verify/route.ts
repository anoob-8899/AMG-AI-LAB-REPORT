import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { AuthError, requireStaffRole, STAFF_ROLES } from "@/lib/auth";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { loadReportByIdFromDb, recordAuditLog } from "@/lib/supabase/repository";
import { classifyTestResult, parseReferenceRange } from "@/lib/reference-range";
import { EnvConfigError, sanitizeErrorMessage } from "@/lib/env";

const TestCorrectionSchema = z.object({
  testId: z.string().uuid(),
  testName: z.string().min(1).max(160).optional(),
  resultValue: z.string().min(1).max(60).optional(),
  unit: z.string().max(40).optional(),
  refText: z.string().max(100).optional(),
  labFlag: z.enum(["H", "L", "CRITICAL", "ABNORMAL", "NORMAL"]).nullable().optional(),
  verifiedByStaff: z.boolean().optional(),
});

const VerifyPayloadSchema = z.object({
  revision: z.string().uuid(),
  testUpdates: z.array(TestCorrectionSchema).optional(),
  verifyAllTests: z.boolean().optional(),
  patientIdentityVerified: z.boolean().optional(),
  verificationNotes: z.string().max(500).optional(),
}).strict();

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireStaffRole(STAFF_ROLES);
    const { id: reportId } = await context.params;
    const supabase = await createServerSupabaseClient();

    const existing = await loadReportByIdFromDb(supabase, reportId);
    if (!existing) {
      return NextResponse.json({ error: "Report not found." }, { status: 404 });
    }

    const rawBody = await req.json().catch(() => null);
    const parsed = VerifyPayloadSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid verification payload." },
        { status: 400 }
      );
    }

    const payload = parsed.data;
    const hasNoAction =
      !payload.testUpdates &&
      payload.verifyAllTests === undefined &&
      payload.patientIdentityVerified === undefined;

    if ((payload.verifyAllTests && payload.testUpdates?.length) || hasNoAction || !existing.tests.length || payload.verifyAllTests && existing.tests.some(t => t.unreadableFlag || !t.resultValue.trim())) {
      return NextResponse.json({ error: "Review and correct unresolved rows first." }, { status: 409 });
    }
    const updates = [];
    const correctionsLog: Array<Record<string, unknown>> = [];

    // 1. Apply individual test corrections & verifications if provided
    if (payload.testUpdates && payload.testUpdates.length > 0) {
      const existingById = new Map(existing.tests.map((t) => [t.id, t]));
      for (const upd of payload.testUpdates) {
        const current = existingById.get(upd.testId);
        if (!current) return NextResponse.json({error:"Unknown test."},{status:400});

        const nextName = upd.testName ?? current.testName;
        const nextVal = upd.resultValue ?? current.resultValue;
        const nextUnit = upd.unit ?? current.unit;
        const nextRefRaw =
          upd.refText !== undefined ? upd.refText : current.referenceRange.rawText;
        const nextFlag = upd.labFlag !== undefined ? upd.labFlag : current.labFlag ?? null;
        const nextVerified = upd.verifiedByStaff === true;
        const unresolved = !nextVal.trim() || (current.unreadableFlag && !upd.resultValue?.trim());
        if (nextVerified && unresolved) return NextResponse.json({error:"Enter a confirmed result first."},{status:409});

        const refSpec = parseReferenceRange(nextRefRaw, nextUnit);
        const classification = classifyTestResult({
          resultValue: nextVal,
          referenceRange: refSpec,
          labFlag: nextFlag,
        });
        const strippedNum = nextVal
          .replace(/^(?:<=|>=|≤|≥|<|>)\s*/, "")
          .replace(/,/g, "")
          .trim();
        const numeric = strippedNum ? Number(strippedNum) : Number.NaN;

        updates.push({
            id: upd.testId,
            test_name: nextName,
            result_value: nextVal,
            numeric_value: Number.isNaN(numeric) ? null : numeric,
            unit: nextUnit,
            reference_range_raw: nextRefRaw,
            reference_min: refSpec.min ?? null,
            reference_max: refSpec.max ?? null,
            reference_comparator: refSpec.comparator ?? null,
            lab_flag: nextFlag,
            classification,
            unreadable_flag: unresolved,
            verified_by_staff: nextVerified,
        });

        correctionsLog.push({
          testId: upd.testId,
          before: {
            testName: current.testName,
            resultValue: current.resultValue,
            unit: current.unit,
            referenceRange: current.referenceRange.rawText,
          },
          after: {
            testName: nextName,
            resultValue: nextVal,
            unit: nextUnit,
            referenceRange: nextRefRaw,
          },
          verified: nextVerified,
        });
      }
    }

    const {error} = await supabase.rpc("verify_report_revision",{
      p_report:reportId,p_revision:payload.revision,p_updates:updates,
      p_verify_all:payload.verifyAllTests === true,p_identity:payload.patientIdentityVerified ?? null,
      p_notes:payload.verificationNotes ?? "Staff verification",
    });
    if (error) return NextResponse.json({error:"Reload the current revision and resolve missing results."},{status:409});
    const report = await loadReportByIdFromDb(supabase,reportId);
    const nextIdentityVerified = report?.patientIdentityVerified === true;
    const allTestsVerified = !!report?.tests.length && report.tests.every(t => t.verifiedByStaff && !t.unreadableFlag && !t.needsVerification);
    const canMarkReportVerified = allTestsVerified && nextIdentityVerified;
    await recordAuditLog(supabase, {
      actorUserId: actor.userId,
      actorRole: actor.roles[0] || "laboratory_staff",
      entityType: "laboratory_report",
      entityId: reportId,
      action:
        correctionsLog.length > 0
          ? "Extracted Results Corrected & Verified"
          : canMarkReportVerified
            ? "Extraction Verification Completed"
            : "Partial Extraction Verification",
      details: {
        verified_by: actor.fullName,
        patient_identity_verified: nextIdentityVerified,
        all_tests_verified: allTestsVerified,
        corrections_count: correctionsLog.length,
        corrections: correctionsLog,
        notes: payload.verificationNotes || null,
      },
    });

    return NextResponse.json({
      report,
      allTestsVerified,
      patientIdentityVerified: nextIdentityVerified,
      readyForExplanation: canMarkReportVerified,
    });
  } catch (err) {
    const status =
      err instanceof AuthError ? err.statusCode : err instanceof EnvConfigError ? err.statusCode : 500;
    return NextResponse.json(
      { error: sanitizeErrorMessage(err, "Unable to verify report.") },
      { status }
    );
  }
}
