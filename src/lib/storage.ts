import crypto from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { EnvConfigError } from "@/lib/env";

if (typeof window !== "undefined") {
  throw new Error("Security violation: src/lib/storage.ts is a server-only module.");
}

export const LAB_REPORTS_BUCKET = "lab-reports";
export const MAX_PDF_BYTES = 20 * 1024 * 1024; // 20 MB

export interface PdfValidationResult {
  valid: boolean;
  error?: string;
  sha256: string;
  safeFileName: string;
  sizeBytes: number;
}

/**
 * Validates that an uploaded buffer is a genuine PDF (checks %PDF- magic bytes,
 * extension/MIME, non-empty size, and 20 MB ceiling) without modifying its contents.
 */
export function validatePdfFile(params: {
  buffer: Buffer;
  fileName: string;
  mimeType?: string;
}): PdfValidationResult {
  const { buffer, fileName, mimeType } = params;
  const safeFileName = sanitizeFileName(fileName || "laboratory-report.pdf");

  if (!buffer || buffer.length === 0) {
    return {
      valid: false,
      error: "Uploaded PDF file is empty.",
      sha256: "",
      safeFileName,
      sizeBytes: 0,
    };
  }

  if (buffer.length > MAX_PDF_BYTES) {
    return {
      valid: false,
      error: "PDF exceeds the 20 MB maximum file size limit.",
      sha256: "",
      safeFileName,
      sizeBytes: buffer.length,
    };
  }

  if (mimeType && mimeType !== "application/pdf" && mimeType !== "application/octet-stream") {
    return {
      valid: false,
      error: `Unsupported file MIME type "${mimeType}". Only application/pdf is allowed.`,
      sha256: "",
      safeFileName,
      sizeBytes: buffer.length,
    };
  }

  if (!safeFileName.toLowerCase().endsWith(".pdf")) {
    return {
      valid: false,
      error: "File must have a .pdf extension.",
      sha256: "",
      safeFileName,
      sizeBytes: buffer.length,
    };
  }

  // Verify PDF magic header (%PDF-)
  const header = buffer.subarray(0, 5).toString("ascii");
  if (header !== "%PDF-") {
    return {
      valid: false,
      error: "Invalid PDF file signature. The uploaded file does not appear to be a valid PDF.",
      sha256: "",
      safeFileName,
      sizeBytes: buffer.length,
    };
  }

  const sha256 = crypto.createHash("sha256").update(buffer).digest("hex");

  return {
    valid: true,
    sha256,
    safeFileName,
    sizeBytes: buffer.length,
  };
}

export function sanitizeFileName(raw: string): string {
  const base = raw.split(/[\\/]/).pop() || "report.pdf";
  return base.replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 120);
}

/**
 * Checks whether an identical PDF (by SHA-256) was already uploaded for the same patient.
 */
export async function findDuplicateReportByHash(
  supabase: SupabaseClient,
  patientId: string,
  sha256: string
): Promise<{ id: string; report_code: string; original_file_name: string } | null> {
  const { data } = await supabase
    .from("laboratory_reports")
    .select("id, report_code, original_file_name")
    .eq("patient_id", patientId)
    .eq("file_sha256", sha256)
    .limit(1)
    .maybeSingle();

  return data ?? null;
}

/**
 * Uploads the unmodified original laboratory PDF into the private `lab-reports` bucket.
 * Uses `upsert: false` so original uploaded PDFs are never overwritten or altered.
 */
export async function uploadOriginalReportPdf(
  supabase: SupabaseClient,
  params: {
    patientId: string;
    reportId: string;
    fileName: string;
    buffer: Buffer;
  }
): Promise<{ storagePath: string }> {
  const safeName = sanitizeFileName(params.fileName);
  const storagePath = `originals/${params.patientId}/${params.reportId}/${safeName}`;

  const { error } = await supabase.storage
    .from(LAB_REPORTS_BUCKET)
    .upload(storagePath, params.buffer, {
      contentType: "application/pdf",
      upsert: false,
    });

  if (error) {
    throw new EnvConfigError(
      `Failed to store original PDF in private storage: ${error.message}`,
      "STORAGE_UPLOAD_FAILED",
      502
    );
  }

  return { storagePath };
}

/**
 * Stores the generated AMG Labs Explained PDF separately from the original PDF.
 */
export async function uploadExplainedReportPdf(
  supabase: SupabaseClient,
  params: {
    patientId: string;
    reportId: string;
    reportCode: string;
    buffer: Buffer;
  }
): Promise<{ storagePath: string }> {
  const safeCode = sanitizeFileName(params.reportCode);
  const storagePath = `explained/${params.patientId}/${params.reportId}/${safeCode}_${crypto.randomUUID()}.pdf`;

  const { error } = await supabase.storage
    .from(LAB_REPORTS_BUCKET)
    .upload(storagePath, params.buffer, {
      contentType: "application/pdf",
      upsert: false,
    });

  if (error) {
    throw new EnvConfigError(
      `Failed to store explained PDF in private storage: ${error.message}`,
      "STORAGE_UPLOAD_FAILED",
      502
    );
  }

  return { storagePath };
}

/**
 * Creates a short-lived expiring signed URL for authorized PDF retrieval.
 * Default expiry: 5 minutes (300 seconds).
 */
export async function createSignedReportUrl(
  supabase: SupabaseClient,
  storagePath: string,
  expiresInSeconds = 300
): Promise<{ signedUrl: string; expiresInSeconds: number }> {
  const clampedExpiry = Math.max(30, Math.min(3600, expiresInSeconds));
  const { data, error } = await supabase.storage
    .from(LAB_REPORTS_BUCKET)
    .createSignedUrl(storagePath, clampedExpiry);

  if (error || !data?.signedUrl) {
    throw new EnvConfigError(
      `Failed to generate expiring signed URL: ${error?.message || "unknown error"}`,
      "STORAGE_SIGNED_URL_FAILED",
      502
    );
  }

  return { signedUrl: data.signedUrl, expiresInSeconds: clampedExpiry };
}

/**
 * Downloads exact PDF bytes server-side from private storage.
 */
export async function downloadReportPdfBytes(
  supabase: SupabaseClient,
  storagePath: string
): Promise<Buffer> {
  const { data, error } = await supabase.storage
    .from(LAB_REPORTS_BUCKET)
    .download(storagePath);

  if (error || !data) {
    throw new EnvConfigError(
      `Failed to retrieve PDF from private storage: ${error?.message || "not found"}`,
      "STORAGE_DOWNLOAD_FAILED",
      404
    );
  }

  const arrayBuffer = await data.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

/**
 * Generates a scoped, single-use signed upload URL for direct browser-to-Supabase-Storage
 * uploads of original laboratory PDFs (bypasses Vercel's ~4.5 MB serverless body limit
 * while preserving the 20 MB PDF ceiling and strict path ownership).
 */
export async function createSignedOriginalUploadUrl(
  supabase: SupabaseClient,
  params: {
    patientId: string;
    reportId: string;
    fileName: string;
  }
): Promise<{ storagePath: string; signedUrl: string; token: string }> {
  const safeName = sanitizeFileName(params.fileName);
  const storagePath = `originals/${params.patientId}/${params.reportId}/${safeName}`;

  const { data, error } = await supabase.storage
    .from(LAB_REPORTS_BUCKET)
    .createSignedUploadUrl(storagePath, { upsert: false });

  if (error || !data?.signedUrl || !data?.token) {
    throw new EnvConfigError(
      `Failed to generate signed upload URL: ${error?.message || "unknown error"}`,
      "STORAGE_SIGNED_UPLOAD_FAILED",
      502
    );
  }

  return {
    storagePath,
    signedUrl: data.signedUrl,
    token: data.token,
  };
}

/**
 * Removes an invalid, duplicate, or failed uploaded object from private storage.
 */
export async function removeStoredReportObject(
  supabase: SupabaseClient,
  storagePath: string
): Promise<void> {
  if (!storagePath) return;
  await supabase.storage.from(LAB_REPORTS_BUCKET).remove([storagePath]).catch(() => {});
}
