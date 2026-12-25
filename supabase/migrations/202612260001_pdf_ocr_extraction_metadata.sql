-- ============================================================================
-- AMG Labs — Smart Health Reports
-- Migration 004: Non-destructive PDF/OCR Extraction & Verification Metadata
-- ============================================================================

-- 1. Add extraction & patient identity verification metadata to laboratory_reports
ALTER TABLE public.laboratory_reports
  ADD COLUMN IF NOT EXISTS page_count INTEGER CHECK (page_count IS NULL OR page_count >= 1),
  ADD COLUMN IF NOT EXISTS extracted_patient_metadata JSONB,
  ADD COLUMN IF NOT EXISTS patient_identity_verified BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS extraction_metadata JSONB;

-- 2. Add source page, OCR confidence, and unreadable value flag to extracted_test_results
ALTER TABLE public.extracted_test_results
  ADD COLUMN IF NOT EXISTS source_page INTEGER CHECK (source_page IS NULL OR source_page >= 1),
  ADD COLUMN IF NOT EXISTS ocr_confidence NUMERIC(4,3) CHECK (ocr_confidence IS NULL OR (ocr_confidence >= 0 AND ocr_confidence <= 1)),
  ADD COLUMN IF NOT EXISTS unreadable_flag BOOLEAN NOT NULL DEFAULT false;

-- 3. Index for quickly locating reports awaiting patient identity verification
CREATE INDEX IF NOT EXISTS idx_reports_identity_unverified
  ON public.laboratory_reports (status, patient_identity_verified)
  WHERE patient_identity_verified = false;
