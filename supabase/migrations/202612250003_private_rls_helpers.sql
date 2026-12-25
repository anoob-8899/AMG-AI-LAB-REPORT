-- ============================================================================
-- AMG Labs — Smart Health Reports
-- Migration 003: Move SECURITY DEFINER RLS helper functions to non-exposed private schema
-- ============================================================================

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.is_lab_staff()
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

CREATE OR REPLACE FUNCTION private.is_authorized_reviewer()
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

CREATE OR REPLACE FUNCTION private.is_lab_admin()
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

REVOKE ALL ON FUNCTION private.is_lab_staff() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_lab_staff() TO authenticated, service_role;

REVOKE ALL ON FUNCTION private.is_authorized_reviewer() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_authorized_reviewer() TO authenticated, service_role;

REVOKE ALL ON FUNCTION private.is_lab_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_lab_admin() TO authenticated, service_role;

-- Update policies to reference private.* helpers
ALTER POLICY "staff_all_patients" ON public.patients USING (private.is_lab_staff()) WITH CHECK (private.is_lab_staff());
ALTER POLICY "staff_all_reports" ON public.laboratory_reports USING (private.is_lab_staff()) WITH CHECK (private.is_lab_staff());
ALTER POLICY "staff_all_test_results" ON public.extracted_test_results USING (private.is_lab_staff()) WITH CHECK (private.is_lab_staff());
ALTER POLICY "staff_all_explanations" ON public.ai_explanations USING (private.is_lab_staff()) WITH CHECK (private.is_lab_staff());
ALTER POLICY "users_read_own_roles" ON public.user_roles USING (user_id = (SELECT auth.uid()) OR private.is_lab_admin());
ALTER POLICY "admin_manage_roles" ON public.user_roles USING (private.is_lab_admin()) WITH CHECK (private.is_lab_admin());
ALTER POLICY "staff_read_profiles" ON public.staff_profiles USING (private.is_lab_staff());
ALTER POLICY "admin_manage_staff_profiles" ON public.staff_profiles USING (private.is_lab_admin()) WITH CHECK (private.is_lab_admin());
ALTER POLICY "staff_manage_patient_permissions" ON public.patient_access_permissions USING (private.is_lab_staff()) WITH CHECK (private.is_lab_staff());
ALTER POLICY "staff_read_approvals" ON public.report_approvals USING (private.is_lab_staff());
ALTER POLICY "reviewer_insert_approvals" ON public.report_approvals WITH CHECK (private.is_authorized_reviewer());
ALTER POLICY "staff_read_history" ON public.report_processing_history USING (private.is_lab_staff());
ALTER POLICY "staff_insert_history" ON public.report_processing_history WITH CHECK (private.is_lab_staff());
ALTER POLICY "staff_manage_deliveries" ON public.delivery_records USING (private.is_lab_staff()) WITH CHECK (private.is_lab_staff());
ALTER POLICY "staff_manage_access_tokens" ON public.secure_report_access_tokens USING (private.is_lab_staff()) WITH CHECK (private.is_lab_staff());
ALTER POLICY "users_read_own_notifications" ON public.notifications USING (recipient_user_id = (SELECT auth.uid()) OR private.is_lab_staff());
ALTER POLICY "users_update_own_notifications" ON public.notifications USING (recipient_user_id = (SELECT auth.uid()) OR private.is_lab_staff()) WITH CHECK (recipient_user_id = (SELECT auth.uid()) OR private.is_lab_staff());
ALTER POLICY "staff_insert_notifications" ON public.notifications WITH CHECK (private.is_lab_staff());
ALTER POLICY "staff_manage_consents" ON public.consent_records USING (private.is_lab_staff()) WITH CHECK (private.is_lab_staff());
ALTER POLICY "staff_read_audit_logs" ON public.audit_logs USING (private.is_lab_staff());
ALTER POLICY "staff_insert_audit_logs" ON public.audit_logs WITH CHECK (private.is_lab_staff());
ALTER POLICY "staff_read_settings" ON public.laboratory_settings USING (private.is_lab_staff());
ALTER POLICY "admin_manage_settings" ON public.laboratory_settings USING (private.is_lab_admin()) WITH CHECK (private.is_lab_admin());
ALTER POLICY "staff_storage_select_lab_reports" ON storage.objects USING (bucket_id = 'lab-reports' AND private.is_lab_staff());
ALTER POLICY "staff_storage_insert_lab_reports" ON storage.objects WITH CHECK (bucket_id = 'lab-reports' AND private.is_lab_staff());
ALTER POLICY "staff_storage_update_lab_reports" ON storage.objects USING (bucket_id = 'lab-reports' AND private.is_lab_staff()) WITH CHECK (bucket_id = 'lab-reports' AND private.is_lab_staff());

-- Drop the public-exposed SECURITY DEFINER functions
DROP FUNCTION IF EXISTS public.is_lab_staff();
DROP FUNCTION IF EXISTS public.is_authorized_reviewer();
DROP FUNCTION IF EXISTS public.is_lab_admin();
