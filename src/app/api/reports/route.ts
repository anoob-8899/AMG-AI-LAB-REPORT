import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { AuthError, requireStaffRole, STAFF_ROLES } from "@/lib/auth";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  listDeliveriesFromDb,
  listReportsFromDb,
  loadReportByIdFromDb,
  persistReportWithTestsInDb,
} from "@/lib/supabase/repository";
import {
  findDuplicateReportByHash,
  uploadOriginalReportPdf,
  validatePdfFile,
} from "@/lib/storage";
import { classifyTestResult, parseReferenceRange } from "@/lib/reference-range";
import { extractLaboratoryPdf, PdfProcessingError } from "@/lib/extraction";
import { EnvConfigError, getServerEnv, sanitizeErrorMessage } from "@/lib/env";
import { LabReport } from "@/types/lab";

export const runtime = "nodejs";
export const maxDuration = 60;

const VALID_CATEGORIES: LabReport["category"][] = [
  "Complete Blood Count",
  "Lipid Profile",
  "Thyroid Profile",
  "Liver Function Test",
  "Kidney Function Test",
  "Blood Glucose",
  "Urine Analysis",
  "Vitamin Tests",
  "General Laboratory Panel",
];

interface IncomingTestInput {
  testName: string;
  testCode: string;
  resultValue: string;
  unit?: string;
  refText?: string;
  methodology?: string;
  labFlag?: "H" | "L" | "CRITICAL" | "ABNORMAL" | "NORMAL" | null;
  labNotes?: string;
  extractionConfidence?: number;
  ocrConfidence?: number;
  sourcePage?: number;
  unreadableFlag?: boolean;
}

export async function GET() {
  try {
    await requireStaffRole(STAFF_ROLES);
    const supabase = await createServerSupabaseClient();
    const [reports, deliveries] = await Promise.all([
      listReportsFromDb(supabase),
      listDeliveriesFromDb(supabase),
    ]);
    return NextResponse.json(
      { reports, deliveries },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const status =
      err instanceof AuthError ? err.statusCode : err instanceof EnvConfigError ? err.statusCode : 500;
    return NextResponse.json(
      { error: sanitizeErrorMessage(err, "Unable to load reports.") },
      { status }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await requireStaffRole(STAFF_ROLES);
    const env = getServerEnv();
    const formData = await req.formData();

    const file = formData.get("file") as File | null;
    const patientId = String(formData.get("patientId") || "").trim();
    const categoryRaw = String(formData.get("category") || "Complete Blood Count");
    const hintCategory = VALID_CATEGORIES.includes(categoryRaw as LabReport["category"])
      ? (categoryRaw as LabReport["category"])
      : "Complete Blood Count";
    const forceOcr = String(formData.get("isScanned") || "false") === "true";
    const testsJson = formData.get("tests") ? String(formData.get("tests")) : "";

    if (!patientId) {
      return NextResponse.json({ error: "patientId is required." }, { status: 400 });
    }
    if (!file) {
      return NextResponse.json({ error: "Original laboratory PDF file is required." }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const validation = validatePdfFile({
      buffer,
      fileName: file.name,
      mimeType: file.type || undefined,
    });
    if (!validation.valid) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const supabase = await createServerSupabaseClient();

    // Duplicate detection by patient + SHA-256
    const duplicate = await findDuplicateReportByHash(supabase, patientId, validation.sha256);
    if (duplicate) {
      return NextResponse.json(
        {
          error: `Duplicate PDF detected: identical file already uploaded as ${duplicate.report_code} (${duplicate.original_file_name}).`,
          duplicateReportId: duplicate.id,
          duplicateReportCode: duplicate.report_code,
        },
        { status: 409 }
      );
    }

    // Fetch selected patient for identity comparison
    const { data: patientRow } = await supabase
      .from("patients")
      .select("id, full_name, patient_code, age, sex")
      .eq("id", patientId)
      .maybeSingle();

    if (!patientRow) {
      return NextResponse.json({ error: "Selected patient record not found." }, { status: 404 });
    }

    let parsedTests: IncomingTestInput[] = [];
    if (testsJson.trim().length > 0 && testsJson.trim() !== "[]") {
      try {
        const raw = JSON.parse(testsJson);
        if (Array.isArray(raw)) parsedTests = raw;
      } catch {
        return NextResponse.json({ error: "Invalid tests JSON payload." }, { status: 400 });
      }
    }

    // Automatic PDF/OCR extraction whenever pre-parsed tests are not provided
    let extractedCategory: LabReport["category"] = hintCategory;
    let isScannedPdf = forceOcr;
    let extractionMethod: "pdf-text" | "ocr" | "hybrid" = forceOcr ? "ocr" : "pdf-text";
    let overallConfidence = 0.9;
    let pageCount: number | undefined;
    let extractedPatientMetadata: LabReport["extractedPatientMetadata"] | undefined;
    let extractionMetadata: LabReport["extractionMetadata"] | undefined;
    let patientIdentityCheck: LabReport["patientIdentityCheck"] | undefined;
    let laboratoryNotes = "Original laboratory PDF archived privately without modification.";

    if (parsedTests.length === 0) {
      const extracted = await extractLaboratoryPdf({
        buffer,
        forceOcr,
        hintCategory,
        selectedPatient: {
          fullName: patientRow.full_name,
          patientCode: patientRow.patient_code,
          age: Number(patientRow.age ?? 0),
          sex: (patientRow.sex as "Male" | "Female" | "Other") || "Other",
        },
        isDemoData: env.DEMO_MODE,
        allowGeminiStructuring: true,
      });

      extractedCategory = extracted.detectedCategory;
      isScannedPdf = extracted.isScannedPdf;
      extractionMethod = extracted.extractionMethod;
      overallConfidence = extracted.overallConfidence;
      pageCount = extracted.pageCount;
      extractedPatientMetadata = extracted.patientMetadata;
      extractionMetadata = extracted.extractionMetadata;
      patientIdentityCheck = extracted.patientIdentityCheck;
      if (extracted.warnings.length > 0) {
        laboratoryNotes = `Original PDF archived unmodified. ${extracted.warnings.join(" ")}`;
      }

      parsedTests = extracted.tests.map((t) => ({
        testName: t.testName,
        testCode: t.testCode,
        resultValue: t.resultValue,
        unit: t.unit,
        refText: t.referenceRangeRaw,
        methodology: t.methodology,
        labFlag: t.labFlag,
        labNotes: t.labNotes,
        extractionConfidence: t.extractionConfidence,
        ocrConfidence: t.ocrConfidence,
        sourcePage: t.sourcePage,
        unreadableFlag: t.unreadableFlag,
      }));
    }

    const reportId = crypto.randomUUID();
    const reportCode = `AMG-RPT-${Math.floor(4100 + Math.random() * 5800)}-${Date.now().toString().slice(-3)}`;

    // Upload unmodified original PDF to private storage bucket
    const { storagePath } = await uploadOriginalReportPdf(supabase, {
      patientId,
      reportId,
      fileName: validation.safeFileName,
      buffer,
    });

    const normalizedTests = parsedTests.map((t) => {
      const unit = t.unit ?? "";
      const refRaw = t.refText ?? "";
      const refSpec = parseReferenceRange(refRaw, unit);
      const classification = classifyTestResult({
        resultValue: t.resultValue,
        referenceRange: refSpec,
        labFlag: t.labFlag ?? null,
      });
      const strippedNum = t.resultValue.replace(/^(?:<=|>=|≤|≥|<|>)\s*/, "").replace(/,/g, "").trim();
      const num = strippedNum ? Number(strippedNum) : Number.NaN;
      const conf =
        typeof t.extractionConfidence === "number"
          ? t.extractionConfidence
          : isScannedPdf
            ? 0.85
            : 0.96;

      return {
        category: extractedCategory,
        testCode: t.testCode,
        testName: t.testName,
        methodology: t.methodology,
        resultValue: t.resultValue,
        numericValue: Number.isNaN(num) ? undefined : num,
        unit,
        referenceRangeRaw: refRaw,
        referenceMin: refSpec.min,
        referenceMax: refSpec.max,
        referenceComparator: refSpec.comparator,
        labFlag: t.labFlag ?? null,
        labNotes: t.labNotes,
        extractionConfidence: conf,
        ocrConfidence: t.ocrConfidence,
        sourcePage: t.sourcePage,
        unreadableFlag: Boolean(t.unreadableFlag),
        // NEVER auto-verify or auto-approve extracted results
        needsVerification: true,
        verifiedByStaff: false,
        classification,
      };
    });

    await persistReportWithTestsInDb(supabase, {
      reportId,
      reportCode,
      patientId,
      category: extractedCategory,
      reportTitle: `${extractedCategory} Report`,
      reportDate:
        extractedPatientMetadata?.reportDate &&
        /^\d{4}-\d{2}-\d{2}$/.test(extractedPatientMetadata.reportDate)
          ? extractedPatientMetadata.reportDate
          : new Date().toISOString().slice(0, 10),
      // Always start in Verification Required — never auto-approved
      status: "Verification Required",
      originalStoragePath: storagePath,
      originalFileName: validation.safeFileName,
      fileSha256: validation.sha256,
      isScannedPdf,
      extractionMethod,
      overallExtractionConfidence: overallConfidence,
      pageCount,
      extractedPatientMetadata,
      patientIdentityVerified: false,
      extractionMetadata,
      laboratoryNotes,
      uploadedByStaffProfileId: actor.staffProfileId,
      actorUserId: actor.userId,
      actorRole: actor.roles[0] || "laboratory_staff",
      tests: normalizedTests,
    });

    const report = await loadReportByIdFromDb(supabase, reportId);
    return NextResponse.json(
      {
        report,
        storagePath,
        sha256: validation.sha256,
        patientIdentityCheck,
        extractionMetadata,
      },
      { status: 201 }
    );
  } catch (err) {
    const status =
      err instanceof PdfProcessingError
        ? err.statusCode
        : err instanceof AuthError
          ? err.statusCode
          : err instanceof EnvConfigError
            ? err.statusCode
            : 500;
    const code =
      err instanceof PdfProcessingError
        ? err.code
        : err instanceof AuthError
          ? err.code
          : err instanceof EnvConfigError
            ? err.code
            : "REPORT_UPLOAD_ERROR";
    return NextResponse.json(
      { error: sanitizeErrorMessage(err, "Unable to upload and persist report."), code },
      { status }
    );
  }
}
