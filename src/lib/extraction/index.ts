import { LabReport } from "@/types/lab";
import { ExtractionPipelineResult, ParsedLabTestItem } from "@/lib/extraction/types";
import { processPdfDocument } from "@/lib/extraction/pdf-processor";
import { comparePatientIdentity, parseLaboratoryPages } from "@/lib/extraction/lab-parser";
import { structureReportWithGemini } from "@/lib/extraction/gemini-structurer";

if (typeof window !== "undefined") {
  throw new Error(
    "Security violation: src/lib/extraction/index.ts is a server-only module."
  );
}

export * from "@/lib/extraction/types";
export { processPdfDocument } from "@/lib/extraction/pdf-processor";
export {
  comparePatientIdentity,
  detectPromptInjection,
  extractPatientMetadata,
  normalizeTestCode,
  parseLaboratoryPages,
} from "@/lib/extraction/lab-parser";
export { structureReportWithGemini } from "@/lib/extraction/gemini-structurer";

/**
 * Full automatic laboratory PDF extraction pipeline:
 * 1. Digital text extraction via PDF.js + automatic scanned-page detection & Tesseract.js OCR
 * 2. Deterministic rule-based laboratory parser + prompt-injection neutralization
 * 3. Optional Gemini-assisted structuring (fictional/demo data only, PII-redacted, grounded)
 *    when rule-based parsing finds too few tests or noisy OCR text
 * 4. Patient identity comparison against the selected patient record
 *
 * Never auto-approves results.
 */
export async function extractLaboratoryPdf(params: {
  buffer: Buffer;
  forceOcr?: boolean;
  hintCategory?: LabReport["category"];
  selectedPatient?: {
    fullName: string;
    patientCode: string;
    age: number;
    sex: "Male" | "Female" | "Other";
  };
  isDemoData?: boolean;
  allowGeminiStructuring?: boolean;
  forceGeminiStructuring?: boolean;
}): Promise<ExtractionPipelineResult> {
  const pipelineStart = Date.now();
  const pdfResult = await processPdfDocument({
    buffer: params.buffer,
    forceOcr: params.forceOcr,
  });

  const parsed = parseLaboratoryPages(pdfResult.pages, params.hintCategory);
  const warnings = [...pdfResult.warnings, ...parsed.warnings];
  let finalTests: ParsedLabTestItem[] = parsed.tests;
  let geminiStructuringUsed = false;
  let geminiUsage: ExtractionPipelineResult["extractionMetadata"]["geminiTokens"] = undefined;
  let rejectedHallucinations: string[] = [];

  // Decide whether Gemini-assisted structuring is needed:
  // trigger if overall tests == 0, or if any substantial page (especially an OCR page) yielded 0 tests
  const pagesWithNoTests = pdfResult.pages.filter(
    (p) =>
      p.charCount >= 50 &&
      !finalTests.some((t) => t.sourcePage === p.pageNumber)
  );
  const hasSubstantialText = pdfResult.pages.some((p) => p.charCount >= 50);
  const needsGeminiAssist =
    params.allowGeminiStructuring !== false &&
    hasSubstantialText &&
    (Boolean(params.forceGeminiStructuring) ||
      finalTests.length === 0 ||
      pagesWithNoTests.length > 0 ||
      (pdfResult.isScannedPdf && finalTests.length < 2));

  if (needsGeminiAssist && params.isDemoData !== false) {
    const targetPages =
      finalTests.length > 0 && pagesWithNoTests.length > 0 && !params.forceGeminiStructuring
        ? pagesWithNoTests
        : pdfResult.pages;
    const geminiResult = await structureReportWithGemini({
      pages: targetPages,
      isDemoData: true,
    });

    if (geminiResult) {
      geminiStructuringUsed = true;
      geminiUsage = geminiResult.usage;
      rejectedHallucinations = geminiResult.rejectedHallucinations;

      if (geminiResult.tests.length > finalTests.length) {
        finalTests = geminiResult.tests;
      } else if (finalTests.length > 0 && geminiResult.tests.length > 0) {
        // Merge any additional grounded tests missed by rule-based parser
        const existingCodes = new Set(finalTests.map((t) => `${t.sourcePage}:${t.testCode}`));
        for (const gt of geminiResult.tests) {
          if (!existingCodes.has(`${gt.sourcePage}:${gt.testCode}`)) {
            finalTests.push(gt);
          }
        }
      }
    }
  }

  if (finalTests.length === 0) {
    warnings.push(
      "No structured laboratory test rows could be automatically extracted. Staff must review the original PDF and enter or correct values manually."
    );
  }

  // Compute overall extraction confidence
  let overallConfidence = 0.5;
  if (finalTests.length > 0) {
    const avg =
      finalTests.reduce((sum, t) => sum + t.extractionConfidence, 0) / finalTests.length;
    overallConfidence = Number(avg.toFixed(3));
  } else if (pdfResult.isScannedPdf) {
    const ocrConfs = pdfResult.pages
      .map((p) => p.ocrConfidence)
      .filter((c): c is number => typeof c === "number");
    if (ocrConfs.length > 0) {
      overallConfidence = Number(
        (ocrConfs.reduce((a, b) => a + b, 0) / ocrConfs.length).toFixed(3)
      );
    }
  }

  const patientIdentityCheck = params.selectedPatient
    ? comparePatientIdentity(parsed.patientMetadata, params.selectedPatient)
    : undefined;

  if (patientIdentityCheck && !patientIdentityCheck.matched) {
    warnings.push(...patientIdentityCheck.mismatches);
  }

  const totalProcessingTimeMs = Date.now() - pipelineStart;

  return {
    pageCount: pdfResult.pageCount,
    isScannedPdf: pdfResult.isScannedPdf,
    extractionMethod: pdfResult.extractionMethod,
    detectedCategory: parsed.detectedCategory,
    patientMetadata: parsed.patientMetadata,
    patientIdentityCheck,
    tests: finalTests,
    overallConfidence,
    extractionMetadata: {
      pageCount: pdfResult.pageCount,
      digitalPages: pdfResult.digitalPages,
      ocrPages: pdfResult.ocrPages,
      processingTimeMs: totalProcessingTimeMs,
      ocrTimeMs: pdfResult.totalOcrMs,
      geminiStructuringUsed,
      geminiTokens: geminiUsage,
      promptInjectionDetected: parsed.promptInjectionDetected,
      rejectedHallucinations:
        rejectedHallucinations.length > 0 ? rejectedHallucinations : undefined,
      warnings: warnings.length > 0 ? warnings : undefined,
    },
    pages: pdfResult.pages,
    warnings,
    promptInjectionDetected: parsed.promptInjectionDetected,
    rejectedHallucinations,
  };
}
