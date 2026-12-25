import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { AuthError, requireStaffRole, STAFF_ROLES } from "@/lib/auth";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createPatientInDb, listPatientsFromDb } from "@/lib/supabase/repository";
import { EnvConfigError, sanitizeErrorMessage } from "@/lib/env";

const CreatePatientSchema = z.object({
  fullName: z.string().min(2).max(160),
  age: z.number().int().min(0).max(130),
  sex: z.enum(["Male", "Female", "Other"]),
  dateOfBirth: z.string().optional(),
  phone: z.string().min(6).max(32),
  email: z.string().email().optional().or(z.literal("")),
  userId: z.string().uuid().optional().nullable(),
  digitalDeliveryConsent: z.boolean().optional(),
  aiExplanationConsent: z.boolean().optional(),
  authorizedChannels: z.array(z.enum(["whatsapp", "sms", "email", "secure_link"])).optional(),
});

export async function GET() {
  try {
    await requireStaffRole(STAFF_ROLES);
    const supabase = await createServerSupabaseClient();
    const patients = await listPatientsFromDb(supabase);
    return NextResponse.json({ patients }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    const status =
      err instanceof AuthError ? err.statusCode : err instanceof EnvConfigError ? err.statusCode : 500;
    return NextResponse.json(
      { error: sanitizeErrorMessage(err, "Unable to list patients.") },
      { status }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await requireStaffRole(STAFF_ROLES);
    const body = await req.json();
    const parsed = CreatePatientSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid patient registration data.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const supabase = await createServerSupabaseClient();
    const patient = await createPatientInDb(supabase, {
      ...parsed.data,
      email: parsed.data.email || undefined,
      recordedByStaffProfileId: actor.staffProfileId,
      actorUserId: actor.userId,
      actorRole: actor.roles[0] || "laboratory_staff",
    });

    return NextResponse.json({ patient }, { status: 201 });
  } catch (err) {
    const status =
      err instanceof AuthError ? err.statusCode : err instanceof EnvConfigError ? err.statusCode : 500;
    return NextResponse.json(
      { error: sanitizeErrorMessage(err, "Unable to register patient.") },
      { status }
    );
  }
}
