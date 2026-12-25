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
    const reports = await listReportsFromDb(supabase);

    return NextResponse.json(
      { reports },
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
