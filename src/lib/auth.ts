import { createAdminSupabaseClient, createServerSupabaseClient, isSupabaseConfigured } from "@/lib/supabase/server";
import { UserRole } from "@/types/lab";

if (typeof window !== "undefined") {
  throw new Error("Security violation: src/lib/auth.ts is a server-only module.");
}

export class AuthError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, statusCode: 401 | 403 = 401, code = "UNAUTHORIZED") {
    super(message);
    this.name = "AuthError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

export interface AuthenticatedActor {
  userId: string;
  email: string;
  roles: UserRole[];
  staffProfileId: string | null;
  fullName: string;
  roleTitle: string | null;
  patientId: string | null;
}

export const STAFF_ROLES: UserRole[] = [
  "laboratory_admin",
  "laboratory_staff",
  "authorized_reviewer",
];

export const REVIEWER_ROLES: UserRole[] = [
  "laboratory_admin",
  "authorized_reviewer",
];

export const RELEASED_REPORT_STATUSES = [
  "Approved",
  "Ready to Send",
  "Sent",
  "Delivered",
  "Viewed",
] as const;

/**
 * Resolves the currently authenticated Supabase user via `auth.getUser()` (server-verified JWT)
 * and loads their server-authoritative roles from `public.user_roles`.
 *
 * NEVER trusts client-supplied roles, headers, or user-editable `user_metadata`.
 */
export async function getAuthenticatedActor(): Promise<AuthenticatedActor | null> {
  if (!isSupabaseConfigured()) {
    return null;
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return null;
  }

  const admin = createAdminSupabaseClient();

  const [rolesRes, staffRes, patientRes] = await Promise.all([
    admin.from("user_roles").select("role").eq("user_id", user.id),
    admin
      .from("staff_profiles")
      .select("id, full_name, role_title, active")
      .eq("user_id", user.id)
      .maybeSingle(),
    admin
      .from("patients")
      .select("id, full_name")
      .eq("user_id", user.id)
      .is("deleted_at", null)
      .maybeSingle(),
  ]);

  const roles: UserRole[] = (rolesRes.data ?? []).map((r) => r.role as UserRole);
  const staffActive = staffRes.data ? staffRes.data.active !== false : false;

  // If staff profile exists but is deactivated, strip staff roles
  const effectiveRoles = !staffActive
    ? roles.filter((r) => r === "patient")
    : roles;

  return {
    userId: user.id,
    email: user.email ?? "",
    roles: effectiveRoles,
    staffProfileId: staffActive && staffRes.data ? staffRes.data.id : null,
    fullName:
      staffRes.data?.full_name ??
      patientRes.data?.full_name ??
      user.email ??
      "Authenticated User",
    roleTitle: staffRes.data?.role_title ?? null,
    patientId: patientRes.data?.id ?? null,
  };
}

/**
 * Enforces server-side staff authentication and role-based authorization.
 * Client-side role switching cannot bypass this check.
 */
export async function requireStaffRole(
  allowedRoles: UserRole[] = STAFF_ROLES
): Promise<AuthenticatedActor> {
  const actor = await getAuthenticatedActor();
  if (!actor) {
    throw new AuthError(
      "Authentication required. Sign in with an authorized AMG Labs account.",
      401,
      "AUTH_REQUIRED"
    );
  }

  const hasRole = actor.roles.some((r) => allowedRoles.includes(r));
  if (!hasRole) {
    throw new AuthError(
      `Forbidden: requires one of [${allowedRoles.join(", ")}].`,
      403,
      "INSUFFICIENT_ROLE"
    );
  }

  return actor;
}

/**
 * Verifies that an authenticated patient is authorized to access a specific report:
 * 1. The report must exist and be in an approved/released status.
 * 2. The authenticated user must either be the patient (`patients.user_id = auth.uid()`)
 *    or hold an active (non-revoked) row in `patient_access_permissions`.
 */
export async function requirePatientReportAccess(reportId: string): Promise<{
  actor: AuthenticatedActor;
  report: {
    id: string;
    patient_id: string;
    status: string;
    file_sha256: string;
    original_storage_path: string;
    explained_storage_path: string | null;
    original_file_name: string;
    report_code: string;
  };
}> {
  const actor = await getAuthenticatedActor();
  if (!actor) {
    throw new AuthError("Patient authentication required.", 401, "AUTH_REQUIRED");
  }

  const admin = createAdminSupabaseClient();
  const { data: report, error } = await admin
    .from("laboratory_reports")
    .select(
      "id, file_sha256, patient_id, status, original_storage_path, explained_storage_path, original_file_name, report_code"
    )
    .eq("id", reportId)
    .maybeSingle();

  if (error || !report) {
    throw new AuthError("Report not found or access denied.", 403, "REPORT_ACCESS_DENIED");
  }

  // Staff with valid staff roles may also access any report via staff endpoints,
  // but for patient access, unapproved reports are strictly forbidden.
  const isReleased = (RELEASED_REPORT_STATUSES as readonly string[]).includes(report.status);
  if (!isReleased) {
    throw new AuthError(
      "This report has not been approved by an authorized reviewer yet.",
      403,
      "REPORT_NOT_APPROVED"
    );
  }

  // Check patient ownership or explicit non-revoked access permission
  const { data: ownedPatient } = await admin
    .from("patients")
    .select("id")
    .eq("id", report.patient_id)
    .eq("user_id", actor.userId)
    .is("deleted_at", null)
    .maybeSingle();

  if (ownedPatient) {
    return { actor, report };
  }

  const { data: permission } = await admin
    .from("patient_access_permissions")
    .select("id")
    .eq("patient_id", report.patient_id)
    .eq("grantee_user_id", actor.userId)
    .is("revoked_at", null)
    .maybeSingle();

  if (permission) {
    return { actor, report };
  }

  throw new AuthError(
    "Forbidden: you are not authorized to access this patient's report.",
    403,
    "PATIENT_ISOLATION_VIOLATION"
  );
}
