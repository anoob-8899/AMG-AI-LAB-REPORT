-- ============================================================================
-- AMG Labs — Smart Health Reports
-- Migration 002: Security & RLS Hardening, Indexes, Explained PDF Path & Private Storage
-- ============================================================================

-- 1. Add explained_storage_path for storing generated explained PDFs in private storage
ALTER TABLE public.laboratory_reports
  ADD COLUMN IF NOT EXISTS explained_storage_path TEXT;

-- 2. Add missing foreign-key & lookup indexes for query performance
CREATE INDEX IF NOT EXISTS idx_user_roles_user ON public.user_roles (user_id);
CREATE INDEX IF NOT EXISTS idx_pap_patient ON public.patient_access_permissions (patient_id);
CREATE INDEX IF NOT EXISTS idx_pap_grantee ON public.patient_access_permissions (grantee_user_id);
CREATE INDEX IF NOT EXISTS idx_ai_explanations_report ON public.ai_explanations (report_id);
CREATE INDEX IF NOT EXISTS idx_ai_explanations_test ON public.ai_explanations (test_result_id);
CREATE INDEX IF NOT EXISTS idx_approvals_report ON public.report_approvals (report_id, decided_at DESC);
CREATE INDEX IF NOT EXISTS idx_history_report ON public.report_processing_history (report_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_deliveries_patient ON public.delivery_records (patient_id);
CREATE INDEX IF NOT EXISTS idx_tokens_report ON public.secure_report_access_tokens (report_id);
CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON public.notifications (recipient_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_consent_patient ON public.consent_records (patient_id, recorded_at DESC);

-- 3. Enable RLS on the 3 tables that were missing it in migration 001
ALTER TABLE public.report_processing_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.laboratory_settings ENABLE ROW LEVEL SECURITY;

-- 4. Harden helper functions with explicit search_path = '' and least-privilege EXECUTE grants
CREATE OR REPLACE FUNCTION public.is_lab_staff()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = (SELECT auth.uid())
      AND role IN ('laboratory_admin', 'laboratory_staff', 'authorized_reviewer')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_authorized_reviewer()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = (SELECT auth.uid())
      AND role IN ('laboratory_admin', 'authorized_reviewer')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_lab_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = (SELECT auth.uid())
      AND role = 'laboratory_admin'
  );
$$;

REVOKE ALL ON FUNCTION public.is_lab_staff() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_lab_staff() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.is_authorized_reviewer() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_authorized_reviewer() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.is_lab_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_lab_admin() TO authenticated, service_role;

-- 5. Tighten existing policies (scope TO authenticated + explicit WITH CHECK)
DROP POLICY IF EXISTS "staff_all_patients" ON public.patients;
CREATE POLICY "staff_all_patients" ON public.patients
  FOR ALL TO authenticated
  USING (public.is_lab_staff())
  WITH CHECK (public.is_lab_staff());

DROP POLICY IF EXISTS "patient_own_profile" ON public.patients;
CREATE POLICY "patient_own_profile" ON public.patients
  FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.patient_access_permissions pap
      WHERE pap.patient_id = patients.id
        AND pap.grantee_user_id = (SELECT auth.uid())
        AND pap.revoked_at IS NULL
    )
  );

DROP POLICY IF EXISTS "staff_all_reports" ON public.laboratory_reports;
CREATE POLICY "staff_all_reports" ON public.laboratory_reports
  FOR ALL TO authenticated
  USING (public.is_lab_staff())
  WITH CHECK (public.is_lab_staff());

DROP POLICY IF EXISTS "patient_own_approved_reports" ON public.laboratory_reports;
CREATE POLICY "patient_own_approved_reports" ON public.laboratory_reports
  FOR SELECT TO authenticated
  USING (
    status IN ('Approved', 'Ready to Send', 'Sent', 'Delivered', 'Viewed')
    AND EXISTS (
      SELECT 1 FROM public.patients p
      WHERE p.id = laboratory_reports.patient_id
        AND (
          p.user_id = (SELECT auth.uid())
          OR EXISTS (
            SELECT 1 FROM public.patient_access_permissions pap
            WHERE pap.patient_id = p.id
              AND pap.grantee_user_id = (SELECT auth.uid())
              AND pap.revoked_at IS NULL
          )
        )
    )
  );

DROP POLICY IF EXISTS "staff_all_test_results" ON public.extracted_test_results;
CREATE POLICY "staff_all_test_results" ON public.extracted_test_results
  FOR ALL TO authenticated
  USING (public.is_lab_staff())
  WITH CHECK (public.is_lab_staff());

DROP POLICY IF EXISTS "patient_own_approved_test_results" ON public.extracted_test_results;
CREATE POLICY "patient_own_approved_test_results" ON public.extracted_test_results
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.laboratory_reports r
      JOIN public.patients p ON p.id = r.patient_id
      WHERE r.id = extracted_test_results.report_id
        AND r.status IN ('Approved', 'Ready to Send', 'Sent', 'Delivered', 'Viewed')
        AND (
          p.user_id = (SELECT auth.uid())
          OR EXISTS (
            SELECT 1 FROM public.patient_access_permissions pap
            WHERE pap.patient_id = p.id
              AND pap.grantee_user_id = (SELECT auth.uid())
              AND pap.revoked_at IS NULL
          )
        )
    )
  );

DROP POLICY IF EXISTS "staff_all_explanations" ON public.ai_explanations;
CREATE POLICY "staff_all_explanations" ON public.ai_explanations
  FOR ALL TO authenticated
  USING (public.is_lab_staff())
  WITH CHECK (public.is_lab_staff());

DROP POLICY IF EXISTS "patient_own_approved_explanations" ON public.ai_explanations;
CREATE POLICY "patient_own_approved_explanations" ON public.ai_explanations
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.laboratory_reports r
      JOIN public.patients p ON p.id = r.patient_id
      WHERE r.id = ai_explanations.report_id
        AND r.status IN ('Approved', 'Ready to Send', 'Sent', 'Delivered', 'Viewed')
        AND (
          p.user_id = (SELECT auth.uid())
          OR EXISTS (
            SELECT 1 FROM public.patient_access_permissions pap
            WHERE pap.patient_id = p.id
              AND pap.grantee_user_id = (SELECT auth.uid())
              AND pap.revoked_at IS NULL
          )
        )
    )
  );

-- 6. Policies for remaining 11 tables

-- user_roles: users can read own roles; only admins can manage roles
CREATE POLICY "users_read_own_roles" ON public.user_roles
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR public.is_lab_admin());

CREATE POLICY "admin_manage_roles" ON public.user_roles
  FOR ALL TO authenticated
  USING (public.is_lab_admin())
  WITH CHECK (public.is_lab_admin());

-- staff_profiles: lab staff can read directory; admins can manage
CREATE POLICY "staff_read_profiles" ON public.staff_profiles
  FOR SELECT TO authenticated
  USING (public.is_lab_staff());

CREATE POLICY "admin_manage_staff_profiles" ON public.staff_profiles
  FOR ALL TO authenticated
  USING (public.is_lab_admin())
  WITH CHECK (public.is_lab_admin());

-- patient_access_permissions: staff manage; grantee can read own grants
CREATE POLICY "staff_manage_patient_permissions" ON public.patient_access_permissions
  FOR ALL TO authenticated
  USING (public.is_lab_staff())
  WITH CHECK (public.is_lab_staff());

CREATE POLICY "patient_read_own_permissions" ON public.patient_access_permissions
  FOR SELECT TO authenticated
  USING (grantee_user_id = (SELECT auth.uid()));

-- report_approvals: staff can read; ONLY authorized_reviewer or laboratory_admin can INSERT
CREATE POLICY "staff_read_approvals" ON public.report_approvals
  FOR SELECT TO authenticated
  USING (public.is_lab_staff());

CREATE POLICY "reviewer_insert_approvals" ON public.report_approvals
  FOR INSERT TO authenticated
  WITH CHECK (public.is_authorized_reviewer());

-- report_processing_history: staff can read & append
CREATE POLICY "staff_read_history" ON public.report_processing_history
  FOR SELECT TO authenticated
  USING (public.is_lab_staff());

CREATE POLICY "staff_insert_history" ON public.report_processing_history
  FOR INSERT TO authenticated
  WITH CHECK (public.is_lab_staff());

-- delivery_records: staff manage; patients can read their own deliveries
CREATE POLICY "staff_manage_deliveries" ON public.delivery_records
  FOR ALL TO authenticated
  USING (public.is_lab_staff())
  WITH CHECK (public.is_lab_staff());

CREATE POLICY "patient_read_own_deliveries" ON public.delivery_records
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.patients p
      WHERE p.id = delivery_records.patient_id
        AND p.user_id = (SELECT auth.uid())
    )
  );

-- secure_report_access_tokens: staff only (patients verify via server-side API route)
CREATE POLICY "staff_manage_access_tokens" ON public.secure_report_access_tokens
  FOR ALL TO authenticated
  USING (public.is_lab_staff())
  WITH CHECK (public.is_lab_staff());

-- notifications: recipient reads/updates own; staff can insert
CREATE POLICY "users_read_own_notifications" ON public.notifications
  FOR SELECT TO authenticated
  USING (recipient_user_id = (SELECT auth.uid()) OR public.is_lab_staff());

CREATE POLICY "users_update_own_notifications" ON public.notifications
  FOR UPDATE TO authenticated
  USING (recipient_user_id = (SELECT auth.uid()) OR public.is_lab_staff())
  WITH CHECK (recipient_user_id = (SELECT auth.uid()) OR public.is_lab_staff());

CREATE POLICY "staff_insert_notifications" ON public.notifications
  FOR INSERT TO authenticated
  WITH CHECK (public.is_lab_staff());

-- consent_records: staff manage; patient can read own consent
CREATE POLICY "staff_manage_consents" ON public.consent_records
  FOR ALL TO authenticated
  USING (public.is_lab_staff())
  WITH CHECK (public.is_lab_staff());

CREATE POLICY "patient_read_own_consents" ON public.consent_records
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.patients p
      WHERE p.id = consent_records.patient_id
        AND p.user_id = (SELECT auth.uid())
    )
  );

-- audit_logs: append-only for staff (no UPDATE/DELETE policies -> immutable)
CREATE POLICY "staff_read_audit_logs" ON public.audit_logs
  FOR SELECT TO authenticated
  USING (public.is_lab_staff());

CREATE POLICY "staff_insert_audit_logs" ON public.audit_logs
  FOR INSERT TO authenticated
  WITH CHECK (public.is_lab_staff());

-- laboratory_settings: authenticated staff can read; only admin can modify
CREATE POLICY "staff_read_settings" ON public.laboratory_settings
  FOR SELECT TO authenticated
  USING (public.is_lab_staff());

CREATE POLICY "admin_manage_settings" ON public.laboratory_settings
  FOR ALL TO authenticated
  USING (public.is_lab_admin())
  WITH CHECK (public.is_lab_admin());

-- Seed default singleton laboratory_settings row if absent
INSERT INTO public.laboratory_settings (
  id, lab_name, subtitle, tagline, contact_phone, contact_email, address_line,
  accreditation_note, retention_days, require_otp_for_patients, medical_disclaimer
) VALUES (
  1,
  'AMG Labs',
  'Smart Health Reports',
  'Beyond Results. Better Understanding.',
  '+91 80 4120 8800',
  'reports@amglabs-demo.invalid',
  'AMG Diagnostics Center, Bengaluru',
  'NABL / ISO 15189 Accredited Clinical Laboratory',
  365,
  true,
  'This report summary is intended to help you understand your laboratory results and does not constitute a medical diagnosis, prescription, or treatment plan. Please review all findings with your qualified physician.'
)
ON CONFLICT (id) DO NOTHING;

-- 7. Private Supabase Storage bucket for original & explained laboratory PDFs
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'lab-reports',
  'lab-reports',
  false,
  20971520,
  ARRAY['application/pdf']
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 20971520,
  allowed_mime_types = ARRAY['application/pdf'];

-- Storage RLS: private bucket, staff can read/upload/update; patients read ONLY via signed URLs issued server-side after authorization check
DROP POLICY IF EXISTS "staff_storage_select_lab_reports" ON storage.objects;
CREATE POLICY "staff_storage_select_lab_reports" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'lab-reports' AND public.is_lab_staff());

DROP POLICY IF EXISTS "staff_storage_insert_lab_reports" ON storage.objects;
CREATE POLICY "staff_storage_insert_lab_reports" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'lab-reports' AND public.is_lab_staff());

DROP POLICY IF EXISTS "staff_storage_update_lab_reports" ON storage.objects;
CREATE POLICY "staff_storage_update_lab_reports" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'lab-reports' AND public.is_lab_staff())
  WITH CHECK (bucket_id = 'lab-reports' AND public.is_lab_staff());
