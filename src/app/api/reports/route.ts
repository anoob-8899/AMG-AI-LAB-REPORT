import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { AuthError, requireStaffRole, STAFF_ROLES } from "@/lib/auth";
import { createAdminSupabaseClient, createServerSupabaseClient } from "@/lib/supabase/server";
import {
  listDeliveriesFromDb,
  listReportsFromDb,
  loadReportByIdFromDb,
  persistReportWithTestsInDb,
} from "@/lib/supabase/repository";
import {
  downloadReportPdfBytes,
  findDuplicateReportByHash,
  removeStoredReportObject,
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
  sourceRow?: number;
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

const StoredUploadSchema = z
  .object({
    reportId: z.string().uuid(),
    patientId: z.string().uuid(),
    storagePath: z.string().min(10).max(400),
    fileName: z.string().min(1).max(200),
    category: z.string().optional().default("Complete Blood Count"),
    isScanned: z.boolean().optional().default(false),
  })
  .strict();

export async function POST(req: NextRequest) {
  let uploadedStoragePathToCleanup: string | null = null;
  try {
    const actor = await requireStaffRole(STAFF_ROLES);
    const env = getServerEnv();
    if (env.DEMO_MODE) return NextResponse.json({error:"Live ingestion requires live mode."},{status:403});

    const contentType = req.headers.get("content-type") || "";
    const isJsonStorageMode = contentType.includes("application/json");

    let patientId = "";
    let hintCategory: LabReport["category"] = "Complete Blood Count";
    let forceOcr = false;
    let fileName = "";
    let mimeType: string | undefined;
    let buffer: Buffer;
    let reportId: string = crypto.randomUUID();
    let preUploadedStoragePath: string | null = null;

    if (isJsonStorageMode) {
      const rawBody = await req.json().catch(() => null);
      const parsed = StoredUploadSchema.safeParse(rawBody);
      if (!parsed.success) {
        return NextResponse.json({ error: "Invalid stored report upload payload." }, { status: 400 });
      }
      patientId = parsed.data.patientId;
      reportId = parsed.data.reportId;
      fileName = parsed.data.fileName;
      hintCategory = VALID_CATEGORIES.includes(parsed.data.category as LabReport["category"])
        ? (parsed.data.category as LabReport["category"])
        : "Complete Blood Count";
      forceOcr = parsed.data.isScanned;

      const expectedPrefix = `originals/${patientId}/${reportId}/`;
      const suffix = parsed.data.storagePath.slice(expectedPrefix.length);
      if (
        !parsed.data.storagePath.startsWith(expectedPrefix) ||
        !suffix ||
        suffix.includes("/") ||
        suffix.includes("..")
      ) {
        return NextResponse.json({ error: "Invalid storage path binding." }, { status: 400 });
      }

      preUploadedStoragePath = parsed.data.storagePath;
      uploadedStoragePathToCleanup = preUploadedStoragePath;

      const admin = createAdminSupabaseClient();
      buffer = await downloadReportPdfBytes(admin, preUploadedStoragePath);
    } else {
      const formData = await req.formData();
      const file = formData.get("file") as File | null;
      patientId = String(formData.get("patientId") || "").trim();
      const categoryRaw = String(formData.get("category") || "Complete Blood Count");
      hintCategory = VALID_CATEGORIES.includes(categoryRaw as LabReport["category"])
        ? (categoryRaw as LabReport["category"])
        : "Complete Blood Count";
      forceOcr = String(formData.get("isScanned") || "false") === "true";
      const testsJson = formData.get("tests") ? String(formData.get("tests")) : "";

      if (!patientId) {
        return NextResponse.json({ error: "patientId is required." }, { status: 400 });
      }
      if (!file) {
        return NextResponse.json({ error: "Original laboratory PDF file is required." }, { status: 400 });
      }
      if (testsJson.trim().length > 0 && testsJson.trim() !== "[]") {
        return NextResponse.json({ error: "Upload the original PDF for server extraction." }, { status: 400 });
      }
      fileName = file.name;
      mimeType = file.type || undefined;
      buffer = Buffer.from(await file.arrayBuffer());
    }

    const validation = validatePdfFile({
      buffer,
      fileName,
      mimeType,
    });
    if (!validation.valid) {
      if (uploadedStoragePathToCleanup) {
        await removeStoredReportObject(createAdminSupabaseClient(), uploadedStoragePathToCleanup);
        uploadedStoragePathToCleanup = null;
      }
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const supabase = await createServerSupabaseClient();

    // Duplicate detection by patient + SHA-256
    const duplicate = await findDuplicateReportByHash(supabase, patientId, validation.sha256);
    if (duplicate) {
      if (uploadedStoragePathToCleanup) {
        await removeStoredReportObject(createAdminSupabaseClient(), uploadedStoragePathToCleanup);
        uploadedStoragePathToCleanup = null;
      }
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
      if (uploadedStoragePathToCleanup) {
        await removeStoredReportObject(createAdminSupabaseClient(), uploadedStoragePathToCleanup);
        uploadedStoragePathToCleanup = null;
      }
      return NextResponse.json({ error: "Selected patient record not found." }, { status: 404 });
    }

    let parsedTests: IncomingTestInput[] = [];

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
        sourceRow: t.sourceRow,
        unreadableFlag: t.unreadableFlag,
      }));
    }

    const reportCode = `AMG-RPT-${Math.floor(4100 + Math.random() * 5800)}-${Date.now().toString().slice(-3)}`;

    // Upload unmodified original PDF to private storage bucket if not already directly uploaded
    let storagePath = preUploadedStoragePath;
    if (!storagePath) {
      const uploaded = await uploadOriginalReportPdf(supabase, {
        patientId,
        reportId,
        fileName: validation.safeFileName,
        buffer,
      });
      storagePath = uploaded.storagePath;
      uploadedStoragePathToCleanup = storagePath;
    }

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
        sourceRow: t.sourceRow,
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
          : "",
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

    // Persistence succeeded — keep the stored original PDF permanently
    uploadedStoragePathToCleanup = null;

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
    if (uploadedStoragePathToCleanup) {
      await removeStoredReportObject(createAdminSupabaseClient(), uploadedStoragePathToCleanup);
    }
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
