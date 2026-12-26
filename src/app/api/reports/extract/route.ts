import { NextRequest, NextResponse } from "next/server";
import { ExtractedTestResult, LabReport } from "@/types/lab";
import { classifyTestResult, parseReferenceRange } from "@/lib/reference-range";
import { validatePdfFile } from "@/lib/storage";
import { extractLaboratoryPdf, PdfProcessingError } from "@/lib/extraction";
import {
  EnvConfigError,
  getServerEnv,
  sanitizeErrorMessage,
} from "@/lib/env";
import { AuthError, requireStaffRole, STAFF_ROLES } from "@/lib/auth";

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

export async function POST(req: NextRequest) {
  try {
    const env = getServerEnv();

    if (!env.DEMO_MODE) return NextResponse.json({ error: "Use authenticated report upload." }, {status:403});
    if ( req.headers.get("x-require-staff-auth") === "true") {
      await requireStaffRole(STAFF_ROLES);
    }

    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const patientId = String(formData.get("patientId") || "").trim();
    const patientName = String(formData.get("patientName") || "Demo Patient").trim();
    const patientCode = String(formData.get("patientCode") || "").trim();
    const patientAge = Number(formData.get("patientAge") || 0);
    const patientSex = (String(formData.get("patientSex") || "Other") as
      | "Male"
      | "Female"
      | "Other");
    const categoryRaw = String(formData.get("category") || "Complete Blood Count");
    const hintCategory = VALID_CATEGORIES.includes(categoryRaw as LabReport["category"])
      ? (categoryRaw as LabReport["category"])
      : "Complete Blood Count";
    const forceOcr = String(formData.get("isScanned") || "false") === "true";
    const uploadedBy = String(formData.get("uploadedBy") || "Laboratory Staff");
    const existingHashesRaw = String(formData.get("existingHashes") || "[]");

    if (!file || file.size === 0) {
      return NextResponse.json(
        {
          error:
            "A laboratory report PDF file is required. Simulated extraction is disabled.",
        },
        { status: 400 }
      );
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

    // Check duplicate SHA-256 against caller-provided hashes for same patient
    let existingHashes: string[] = [];
    try {
      const parsed = JSON.parse(existingHashesRaw);
      if (Array.isArray(parsed)) {
        existingHashes = parsed.map((h) => String(h));
      }
    } catch {
      existingHashes = [];
    }

    const shortHash = `sha256:${validation.sha256.slice(0, 16)}`;
    if (
      existingHashes.includes(validation.sha256) ||
      existingHashes.includes(shortHash)
    ) {
      return NextResponse.json(
        {
          error:
            "Duplicate PDF detected: an identical laboratory PDF has already been uploaded for this patient.",
          code: "DUPLICATE_PDF",
          sha256: validation.sha256,
        },
        { status: 409 }
      );
    }

    // Run real automatic PDF.js + Tesseract.js OCR + rule-based + optional Gemini structuring
    const extracted = await extractLaboratoryPdf({
      buffer,
      forceOcr,
      hintCategory,
      selectedPatient: patientCode
        ? {
            fullName: patientName,
            patientCode,
            age: patientAge,
            sex: patientSex,
          }
        : undefined,
      isDemoData: env.DEMO_MODE,
      allowGeminiStructuring: true,
    });

    const reportId = `rpt-${Date.now()}`;
    const reportCode =
      extracted.patientMetadata.reportNumber ||
      `AMG-RPT-${Math.floor(4100 + Math.random() * 5800)}`;

    // NEVER auto-approve: every test starts unverified and requires explicit staff confirmation
    const tests: ExtractedTestResult[] = extracted.tests.map((item, idx) => {
      const refSpec = parseReferenceRange(item.referenceRangeRaw, item.unit);
      const classification = classifyTestResult({
        resultValue: item.resultValue,
        referenceRange: refSpec,
        labFlag: item.labFlag ?? null,
      });

      return {
        id: `${reportId}-t-${idx + 1}`,
        reportId,
        category: item.category,
        testName: item.testName,
        testCode: item.testCode,
        methodology: item.methodology,
        resultValue: item.resultValue,
        numericValue: item.numericValue,
        unit: item.unit,
        referenceRange: refSpec,
        labFlag: item.labFlag ?? null,
        labNotes: item.labNotes,
        extractionConfidence: item.extractionConfidence,
        ocrConfidence: item.ocrConfidence,
        sourcePage: item.sourcePage,
        sourceRow: item.sourceRow,
        unreadableFlag: item.unreadableFlag,
        needsVerification: true,
        verifiedByStaff: false,
        classification,
      };
    });

    const now = new Date();
    const queueTime = `${String(now.getHours()).padStart(2, "0")}:${String(
      now.getMinutes()
    ).padStart(2, "0")}`;

    const reportDate =
      extracted.patientMetadata.reportDate &&
      /^\d{4}-\d{2}-\d{2}$/.test(extracted.patientMetadata.reportDate)
        ? extracted.patientMetadata.reportDate
        : "";

    const methodLabel =
      extracted.extractionMethod === "hybrid"
        ? `Hybrid PDF text + OCR (${extracted.extractionMetadata.digitalPages.length} text, ${extracted.extractionMetadata.ocrPages.length} OCR pages)`
        : extracted.extractionMethod === "ocr"
          ? `Local Tesseract.js OCR (${extracted.pageCount} page(s))`
          : `Digital PDF.js text (${extracted.pageCount} page(s))`;

    const report: LabReport = {
      id: reportId,
      reportCode,
      patientId: patientId || "pt-1",
      patientName,
      patientCode: patientCode || "AMG-PT-2099",
      patientAge,
      patientSex,
      category: extracted.detectedCategory,
      reportTitle: `${extracted.detectedCategory} Report`,
      reportDate,
      queueTime,
      // Always start in Verification Required — never auto-approved
      status: "Verification Required",
      originalFileName: validation.safeFileName,
      fileHash: shortHash,
      isScannedPdf: extracted.isScannedPdf,
      extractionMethod: extracted.extractionMethod,
      overallExtractionConfidence: extracted.overallConfidence,
      pageCount: extracted.pageCount,
      extractedPatientMetadata: extracted.patientMetadata,
      patientIdentityVerified: false,
      patientIdentityCheck: extracted.patientIdentityCheck,
      extractionMetadata: extracted.extractionMetadata,
      laboratoryNotes:
        extracted.warnings.length > 0
          ? `Original PDF preserved unmodified. ${extracted.warnings.join(" ")}`
          : `Original PDF preserved unmodified. Extracted via ${methodLabel}.`,
      tests,
      latestUpdateTitle: "Extraction verification required",
      latestUpdateDetail:
        extracted.patientIdentityCheck && !extracted.patientIdentityCheck.matched
          ? "Patient identity mismatch detected — staff verification required"
          : `${tests.length} marker(s) extracted via ${extracted.extractionMethod}; staff verification required`,
      auditLog: [
        {
          id: `aud-${Date.now()}`,
          reportId,
          timestamp: now.toISOString(),
          actorName: uploadedBy,
          actorRole: "laboratory_staff",
          action: "Report Uploaded & Extracted",
          details: `Stored ${validation.safeFileName} (${shortHash}, ${extracted.pageCount}p) via ${methodLabel}. Extracted ${tests.length} test(s) in ${extracted.extractionMetadata.processingTimeMs}ms.`,
        },
      ],
      isDemoData: env.DEMO_MODE,
    };

    return NextResponse.json({
      report,
      sha256: validation.sha256,
      extraction: {
        pageCount: extracted.pageCount,
        isScannedPdf: extracted.isScannedPdf,
        extractionMethod: extracted.extractionMethod,
        overallConfidence: extracted.overallConfidence,
        patientMetadata: extracted.patientMetadata,
        patientIdentityCheck: extracted.patientIdentityCheck,
        extractionMetadata: extracted.extractionMetadata,
        warnings: extracted.warnings,
        promptInjectionDetected: extracted.promptInjectionDetected,
        rejectedHallucinations: extracted.rejectedHallucinations,
      },
    });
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
            : "EXTRACTION_ERROR";

    return NextResponse.json(
      { error: sanitizeErrorMessage(err, "Extraction error"), code },
      { status }
    );
  }
}
