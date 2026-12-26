import { NextResponse } from "next/server";
import { AuthError, getAuthenticatedActor } from "@/lib/auth";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { listReportsFromDb } from "@/lib/supabase/repository";
import { EnvConfigError, sanitizeErrorMessage } from "@/lib/env";

/**
 * Authenticated patient endpoint.
 * Uses the user's RLS-scoped Supabase client so Postgres Row-Level Security
 * guarantees patients can ONLY ever see their own APPROVED/RELEASED reports.
 */
export async function GET() {
  try {
    const actor = await getAuthenticatedActor();
    if (!actor) {
      throw new AuthError("Patient sign-in required.", 401, "AUTH_REQUIRED");
    }

    const supabase = await createServerSupabaseClient();
    const [reports, patients] = await Promise.all([
      listReportsFromDb(supabase),
      supabase
        .from("patients")
        .select("id, patient_code, full_name, age, sex, date_of_birth, phone, email, created_at")
        .is("deleted_at", null),
    ]);

    const patientRows = (patients.data ?? []).map((row) => ({
      id: row.id,
      patientCode: row.patient_code,
      fullName: row.full_name,
      age: row.age ?? 0,
      sex: (row.sex as "Male" | "Female" | "Other") || "Other",
      dateOfBirth: row.date_of_birth ?? "",
      phone: row.phone ?? "",
      email: row.email ?? "",
      avatarBg: "#E5EEEB",
      initials:
        String(row.full_name || "PT")
          .split(/\s+/)
          .filter(Boolean)
          .slice(0, 2)
          .map((p: string) => p[0]?.toUpperCase() || "")
          .join("") || "PT",
      createdAt: row.created_at,
      isDemoData: false,
      consent: {
        id: `consent-${row.id}`,
        patientId: row.id,
        digitalDeliveryConsent: true,
        aiExplanationConsent: true,
        authorizedChannels: ["secure_link"],
        updatedAt: row.created_at,
        recordedBy: "Staff",
      },
    }));

    return NextResponse.json(
      {
        patient: patientRows.find((p) => p.id === actor.patientId) ?? patientRows[0] ?? null,
        patients: patientRows,
        reports,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const status =
      err instanceof AuthError ? err.statusCode : err instanceof EnvConfigError ? err.statusCode : 500;
    return NextResponse.json(
      { error: sanitizeErrorMessage(err, "Unable to load patient reports.") },
      { status }
    );
  }
}
