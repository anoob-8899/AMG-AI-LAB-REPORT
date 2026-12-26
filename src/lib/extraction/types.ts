import {
  ExtractedPatientMetadata,
  LabReport,
  PatientIdentityCheck,
  ReportExtractionMetadata,
} from "@/types/lab";

export type PdfErrorCode =
  | "PDF_EMPTY"
  | "PDF_TOO_LARGE"
  | "PDF_INVALID_SIGNATURE"
  | "PDF_CORRUPTED"
  | "PDF_PASSWORD_PROTECTED"
  | "PDF_TOO_MANY_PAGES"
  | "PDF_PROCESSING_TIMEOUT"
  | "OCR_ENGINE_ERROR";

export class PdfProcessingError extends Error {
  public readonly code: PdfErrorCode;
  public readonly statusCode: number;

  constructor(message: string, code: PdfErrorCode, statusCode = 400) {
    super(message);
    this.name = "PdfProcessingError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

export interface PageExtractionResult {
  pageNumber: number;
  method: "pdf-text" | "ocr";
  text: string;
  lines: string[];
  ocrConfidence?: number; // 0 to 1
  wordCount: number;
  charCount: number;
  renderMs?: number;
  ocrMs?: number;
  lowConfidenceLines?: string[];
}

export interface PdfDocumentExtraction {
  pageCount: number;
  isScannedPdf: boolean;
  extractionMethod: "pdf-text" | "ocr" | "hybrid";
  digitalPages: number[];
  ocrPages: number[];
  pages: PageExtractionResult[];
  totalProcessingMs: number;
  totalOcrMs: number;
  warnings: string[];
}

export interface ParsedLabTestItem {
  category: string;
  testName: string;
  testCode: string;
  methodology?: string;
  resultValue: string;
  numericValue?: number;
  unit: string;
  referenceRangeRaw: string;
  labFlag?: "H" | "L" | "CRITICAL" | "ABNORMAL" | "NORMAL" | null;
  labNotes?: string;
  sourceRow?: number;
  sourcePage: number;
  extractionConfidence: number; // 0 to 1
  ocrConfidence?: number; // 0 to 1
  unreadableFlag: boolean;
  missingUnit: boolean;
  missingReferenceRange: boolean;
}

export interface GeminiStructuringUsage {
  model: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  durationMs: number;
}

export interface ExtractionPipelineResult {
  pageCount: number;
  isScannedPdf: boolean;
  extractionMethod: "pdf-text" | "ocr" | "hybrid";
  detectedCategory: LabReport["category"];
  patientMetadata: ExtractedPatientMetadata;
  patientIdentityCheck?: PatientIdentityCheck;
  tests: ParsedLabTestItem[];
  overallConfidence: number;
  extractionMetadata: ReportExtractionMetadata;
  pages: PageExtractionResult[];
  warnings: string[];
  promptInjectionDetected: boolean;
  rejectedHallucinations: string[];
}
