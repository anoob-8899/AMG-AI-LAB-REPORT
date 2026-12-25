import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { AuthError, requireStaffRole, STAFF_ROLES } from "@/lib/auth";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { loadReportByIdFromDb, recordAuditLog } from "@/lib/supabase/repository";
import { classifyTestResult, parseReferenceRange } from "@/lib/reference-range";
import { EnvConfigError, sanitizeErrorMessage } from "@/lib/env";

const TestCorrectionSchema = z.object({
  testId: z.string().min(1),
  testName: z.string().min(1).max(160).optional(),
  resultValue: z.string().min(1).max(60).optional(),
  unit: z.string().max(40).optional(),
  refText: z.string().max(100).optional(),
  labFlag: z.enum(["H", "L", "CRITICAL", "ABNORMAL", "NORMAL"]).nullable().optional(),
  verifiedByStaff: z.boolean().optional(),
});

const VerifyPayloadSchema = z.object({
  testUpdates: z.array(TestCorrectionSchema).optional(),
  verifyAllTests: z.boolean().optional(),
  patientIdentityVerified: z.boolean().optional(),
  verificationNotes: z.string().max(500).optional(),
});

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

    const rawBody = await req.json().catch(() => ({}));
    const parsed = VerifyPayloadSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid verification payload." },
        { status: 400 }
      );
    }

    const payload = parsed.data;
    const isSimpleFullVerify =
      !payload.testUpdates &&
      payload.verifyAllTests === undefined &&
      payload.patientIdentityVerified === undefined;

    const correctionsLog: Array<Record<string, unknown>> = [];

    // 1. Apply individual test corrections & verifications if provided
    if (payload.testUpdates && payload.testUpdates.length > 0) {
      const existingById = new Map(existing.tests.map((t) => [t.id, t]));
      for (const upd of payload.testUpdates) {
        const current = existingById.get(upd.testId);
        if (!current) continue;

        const nextName = upd.testName ?? current.testName;
        const nextVal = upd.resultValue ?? current.resultValue;
        const nextUnit = upd.unit ?? current.unit;
        const nextRefRaw =
          upd.refText !== undefined ? upd.refText : current.referenceRange.rawText;
        const nextFlag = upd.labFlag !== undefined ? upd.labFlag : current.labFlag ?? null;
        const nextVerified = upd.verifiedByStaff ?? true;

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

        const { error: updErr } = await supabase
          .from("extracted_test_results")
          .update({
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
            unreadable_flag: false,
            verified_by_staff: nextVerified,
            needs_verification: !nextVerified,
            verified_by: nextVerified ? actor.staffProfileId : null,
          })
          .eq("id", upd.testId)
          .eq("report_id", reportId);

        if (updErr) {
          throw new EnvConfigError(
            `Failed to update test result ${upd.testId}: ${updErr.message}`,
            "DB_WRITE_ERROR",
            500
          );
        }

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

    // 2. Mark all tests verified if requested (or legacy empty POST)
    if (payload.verifyAllTests || isSimpleFullVerify) {
      const { error: testsErr } = await supabase
        .from("extracted_test_results")
        .update({
          verified_by_staff: true,
          needs_verification: false,
          unreadable_flag: false,
          verified_by: actor.staffProfileId,
        })
        .eq("report_id", reportId);

      if (testsErr) {
        throw new EnvConfigError(
          `Failed to verify test results: ${testsErr.message}`,
          "DB_WRITE_ERROR",
          500
        );
      }
    }

    // 3. Determine updated patient identity verification state
    const nextIdentityVerified =
      payload.patientIdentityVerified !== undefined
        ? payload.patientIdentityVerified
        : isSimpleFullVerify
          ? true
          : Boolean(existing.patientIdentityVerified);

    // Reload tests to check if every marker is now verified
    const { data: latestTests } = await supabase
      .from("extracted_test_results")
      .select("id, verified_by_staff")
      .eq("report_id", reportId);

    const allTestsVerified =
      Array.isArray(latestTests) &&
      latestTests.length > 0 &&
      latestTests.every((t) => Boolean(t.verified_by_staff));

    const canMarkReportVerified = allTestsVerified && nextIdentityVerified;
    const nextStatus = canMarkReportVerified
      ? existing.status === "Verification Required" || existing.status === "Uploaded"
        ? "Verified"
        : existing.status
      : "Verification Required";

    const { error: repErr } = await supabase
      .from("laboratory_reports")
      .update({
        patient_identity_verified: nextIdentityVerified,
        status: nextStatus,
        updated_at: new Date().toISOString(),
      })
      .eq("id", reportId);

    if (repErr) {
      throw new EnvConfigError(
        `Failed to update report verification state: ${repErr.message}`,
        "DB_WRITE_ERROR",
        500
      );
    }

    if (nextStatus !== existing.status) {
      await supabase.from("report_processing_history").insert({
        report_id: reportId,
        from_status: existing.status,
        to_status: nextStatus,
        changed_by: actor.userId,
        note:
          payload.verificationNotes ||
          `Extraction verification updated by ${actor.fullName} (identity verified: ${nextIdentityVerified}).`,
      });
    }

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

    const report = await loadReportByIdFromDb(supabase, reportId);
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
