-- ============================================================================
-- AMG Labs — Smart Health Reports
-- Production PostgreSQL / Supabase Schema + Row-Level Security (RLS) Policies
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. User Roles
CREATE TABLE IF NOT EXISTS public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (
    role IN ('laboratory_admin', 'laboratory_staff', 'authorized_reviewer', 'patient')
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);

-- 2. Staff Profiles
CREATE TABLE IF NOT EXISTS public.staff_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  role_title TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Patients
CREATE TABLE IF NOT EXISTS public.patients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  patient_code TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  age INTEGER CHECK (age >= 0 AND age <= 130),
  sex TEXT CHECK (sex IN ('Male', 'Female', 'Other')),
  date_of_birth DATE,
  phone TEXT NOT NULL,
  email TEXT,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Patient Access Permissions (explicit mapping for patient-to-account isolation)
CREATE TABLE IF NOT EXISTS public.patient_access_permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  grantee_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  relationship TEXT NOT NULL DEFAULT 'self',
  granted_by UUID REFERENCES auth.users(id),
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (patient_id, grantee_user_id)
);

-- 5. Laboratory Reports
CREATE TABLE IF NOT EXISTS public.laboratory_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_code TEXT NOT NULL UNIQUE,
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE RESTRICT,
  category TEXT NOT NULL,
  report_title TEXT NOT NULL,
  report_date DATE NOT NULL,
  status TEXT NOT NULL CHECK (
    status IN (
      'Uploaded',
      'Extracting',
      'Verification Required',
      'Verified',
      'Generating Explanation',
      'Awaiting Review',
      'Approved',
      'Ready to Send',
      'Sent',
      'Delivered',
      'Viewed'
    )
  ),
  original_storage_path TEXT NOT NULL,
  original_file_name TEXT NOT NULL,
  file_sha256 TEXT NOT NULL,
  is_scanned_pdf BOOLEAN NOT NULL DEFAULT false,
  extraction_method TEXT NOT NULL DEFAULT 'pdf-text',
  overall_extraction_confidence NUMERIC(4,3),
  laboratory_notes TEXT,
  uploaded_by UUID REFERENCES public.staff_profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 6. Extracted Test Results (original values preserved; classification deterministic)
CREATE TABLE IF NOT EXISTS public.extracted_test_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id UUID NOT NULL REFERENCES public.laboratory_reports(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  test_code TEXT NOT NULL,
  test_name TEXT NOT NULL,
  methodology TEXT,
  result_value TEXT NOT NULL,
  numeric_value NUMERIC,
  unit TEXT NOT NULL DEFAULT '',
  reference_range_raw TEXT NOT NULL DEFAULT '',
  reference_min NUMERIC,
  reference_max NUMERIC,
  reference_comparator TEXT CHECK (
    reference_comparator IN ('range', 'lt', 'lte', 'gt', 'gte', 'qualitative', 'ambiguous')
  ),
  lab_flag TEXT CHECK (lab_flag IN ('H', 'L', 'CRITICAL', 'ABNORMAL', 'NORMAL')),
  lab_notes TEXT,
  extraction_confidence NUMERIC(4,3) NOT NULL DEFAULT 1.000,
  needs_verification BOOLEAN NOT NULL DEFAULT false,
  verified_by_staff BOOLEAN NOT NULL DEFAULT false,
  verified_by UUID REFERENCES public.staff_profiles(id),
  classification TEXT NOT NULL CHECK (
    classification IN ('within_range', 'below_range', 'above_range', 'critical_urgent', 'unclassified')
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 7. AI Explanations
CREATE TABLE IF NOT EXISTS public.ai_explanations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id UUID NOT NULL REFERENCES public.laboratory_reports(id) ON DELETE CASCADE,
  test_result_id UUID REFERENCES public.extracted_test_results(id) ON DELETE CASCADE,
  summary_text TEXT,
  what_it_measures TEXT,
  what_value_means TEXT,
  range_relation TEXT,
  limitations TEXT,
  doctor_discussion TEXT,
  ai_mode TEXT NOT NULL CHECK (ai_mode IN ('live', 'demonstration')),
  model_name TEXT,
  edited_by_reviewer BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 8. Report Approvals (mandatory gate before patient access)
CREATE TABLE IF NOT EXISTS public.report_approvals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id UUID NOT NULL REFERENCES public.laboratory_reports(id) ON DELETE CASCADE,
  reviewer_id UUID NOT NULL REFERENCES public.staff_profiles(id),
  decision TEXT NOT NULL CHECK (decision IN ('approved', 'correction_requested')),
  reviewer_notes TEXT,
  decided_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 9. Report Processing History
CREATE TABLE IF NOT EXISTS public.report_processing_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id UUID NOT NULL REFERENCES public.laboratory_reports(id) ON DELETE CASCADE,
  from_status TEXT,
  to_status TEXT NOT NULL,
  changed_by UUID REFERENCES auth.users(id),
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 10. Delivery Records
CREATE TABLE IF NOT EXISTS public.delivery_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id UUID NOT NULL REFERENCES public.laboratory_reports(id) ON DELETE CASCADE,
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE RESTRICT,
  channel TEXT NOT NULL CHECK (channel IN ('whatsapp', 'sms', 'email', 'secure_link')),
  recipient_masked TEXT NOT NULL,
  status TEXT NOT NULL CHECK (
    status IN ('pending', 'simulated_sent', 'sent', 'delivered', 'failed', 'revoked')
  ),
  is_simulated BOOLEAN NOT NULL DEFAULT false,
  provider_message_id TEXT,
  failure_reason TEXT,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  delivered_at TIMESTAMPTZ,
  viewed_at TIMESTAMPTZ
);

-- 11. Secure Report Access Tokens
CREATE TABLE IF NOT EXISTS public.secure_report_access_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id UUID NOT NULL REFERENCES public.laboratory_reports(id) ON DELETE CASCADE,
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  otp_verified BOOLEAN NOT NULL DEFAULT false,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  last_accessed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 12. Notifications
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  report_id UUID REFERENCES public.laboratory_reports(id) ON DELETE CASCADE,
  severity TEXT NOT NULL CHECK (severity IN ('info', 'warning', 'urgent')),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 13. Consent Records
CREATE TABLE IF NOT EXISTS public.consent_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  digital_delivery_consent BOOLEAN NOT NULL DEFAULT false,
  ai_explanation_consent BOOLEAN NOT NULL DEFAULT false,
  authorized_channels TEXT[] NOT NULL DEFAULT ARRAY['secure_link'],
  recorded_by UUID REFERENCES public.staff_profiles(id),
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 14. Audit Logs (immutable compliance & change trail)
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID REFERENCES auth.users(id),
  actor_role TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  action TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 15. Laboratory Settings
CREATE TABLE IF NOT EXISTS public.laboratory_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  lab_name TEXT NOT NULL DEFAULT 'AMG Labs',
  subtitle TEXT NOT NULL DEFAULT 'Smart Health Reports',
  tagline TEXT NOT NULL DEFAULT 'Beyond Results. Better Understanding.',
  contact_phone TEXT,
  contact_email TEXT,
  address_line TEXT,
  accreditation_note TEXT,
  retention_days INTEGER NOT NULL DEFAULT 365,
  require_otp_for_patients BOOLEAN NOT NULL DEFAULT true,
  medical_disclaimer TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- INDEXES
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_reports_patient_date ON public.laboratory_reports (patient_id, report_date DESC);
CREATE INDEX IF NOT EXISTS idx_reports_status ON public.laboratory_reports (status);
CREATE INDEX IF NOT EXISTS idx_reports_sha256 ON public.laboratory_reports (file_sha256);
CREATE INDEX IF NOT EXISTS idx_test_results_report ON public.extracted_test_results (report_id);
CREATE INDEX IF NOT EXISTS idx_test_results_code ON public.extracted_test_results (test_code);
CREATE INDEX IF NOT EXISTS idx_deliveries_report ON public.delivery_records (report_id);
CREATE INDEX IF NOT EXISTS idx_tokens_expires ON public.secure_report_access_tokens (expires_at);
CREATE INDEX IF NOT EXISTS idx_audit_entity ON public.audit_logs (entity_type, entity_id, created_at DESC);

-- ============================================================================
-- ROW-LEVEL SECURITY (RLS)
-- ============================================================================
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.patients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.patient_access_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.laboratory_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.extracted_test_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_explanations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.report_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.secure_report_access_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consent_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Helper function to check staff role
CREATE OR REPLACE FUNCTION public.is_lab_staff()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid()
      AND role IN ('laboratory_admin', 'laboratory_staff', 'authorized_reviewer')
  );
$$;

-- Patients: staff can manage; patients can ONLY see their own record
CREATE POLICY "staff_all_patients" ON public.patients
  FOR ALL USING (public.is_lab_staff());

CREATE POLICY "patient_own_profile" ON public.patients
  FOR SELECT USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.patient_access_permissions pap
      WHERE pap.patient_id = patients.id
        AND pap.grantee_user_id = auth.uid()
        AND pap.revoked_at IS NULL
    )
  );

-- Laboratory Reports: staff see all; patients ONLY see their own APPROVED/RELEASED reports
CREATE POLICY "staff_all_reports" ON public.laboratory_reports
  FOR ALL USING (public.is_lab_staff());

CREATE POLICY "patient_own_approved_reports" ON public.laboratory_reports
  FOR SELECT USING (
    status IN ('Approved', 'Ready to Send', 'Sent', 'Delivered', 'Viewed')
    AND EXISTS (
      SELECT 1 FROM public.patients p
      WHERE p.id = laboratory_reports.patient_id
        AND (
          p.user_id = auth.uid()
          OR EXISTS (
            SELECT 1 FROM public.patient_access_permissions pap
            WHERE pap.patient_id = p.id
              AND pap.grantee_user_id = auth.uid()
              AND pap.revoked_at IS NULL
          )
        )
    )
  );

-- Extracted Test Results & AI Explanations inherit report authorization strictly
CREATE POLICY "staff_all_test_results" ON public.extracted_test_results
  FOR ALL USING (public.is_lab_staff());

CREATE POLICY "patient_own_approved_test_results" ON public.extracted_test_results
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.laboratory_reports r
      WHERE r.id = extracted_test_results.report_id
        AND r.status IN ('Approved', 'Ready to Send', 'Sent', 'Delivered', 'Viewed')
    )
  );

CREATE POLICY "staff_all_explanations" ON public.ai_explanations
  FOR ALL USING (public.is_lab_staff());

CREATE POLICY "patient_own_approved_explanations" ON public.ai_explanations
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.laboratory_reports r
      WHERE r.id = ai_explanations.report_id
        AND r.status IN ('Approved', 'Ready to Send', 'Sent', 'Delivered', 'Viewed')
    )
  );
