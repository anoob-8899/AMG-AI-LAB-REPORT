import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { AuthError, requireStaffRole, STAFF_ROLES } from "@/lib/auth";
import { createAdminSupabaseClient, createServerSupabaseClient } from "@/lib/supabase/server";
import { createSignedOriginalUploadUrl, MAX_PDF_BYTES, sanitizeFileName } from "@/lib/storage";
import { EnvConfigError, getServerEnv, sanitizeErrorMessage } from "@/lib/env";

const UploadUrlRequestSchema = z
  .object({
    patientId: z.string().uuid(),
    fileName: z.string().min(1).max(200),
    fileSizeBytes: z.number().int().min(1).max(MAX_PDF_BYTES),
  })
  .strict();

export async function POST(req: NextRequest) {
  try {
    await requireStaffRole(STAFF_ROLES);
    const env = getServerEnv();
    if (env.DEMO_MODE) {
      return NextResponse.json(
        { error: "Direct storage upload is only available in live mode." },
        { status: 403 }
      );
    }

    const rawBody = await req.json().catch(() => null);
    const parsed = UploadUrlRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Valid patientId, PDF fileName, and fileSizeBytes (<= 20 MB) are required." },
        { status: 400 }
      );
    }

    const safeFileName = sanitizeFileName(parsed.data.fileName);
    if (!safeFileName.toLowerCase().endsWith(".pdf")) {
      return NextResponse.json({ error: "File must have a .pdf extension." }, { status: 400 });
    }

    const supabase = await createServerSupabaseClient();
    const { data: patientRow } = await supabase
      .from("patients")
      .select("id")
      .eq("id", parsed.data.patientId)
      .is("deleted_at", null)
      .maybeSingle();

    if (!patientRow) {
      return NextResponse.json({ error: "Selected patient record not found." }, { status: 404 });
    }

    const reportId = crypto.randomUUID();
    const admin = createAdminSupabaseClient();
    const signed = await createSignedOriginalUploadUrl(admin, {
      patientId: parsed.data.patientId,
      reportId,
      fileName: safeFileName,
    });

    return NextResponse.json(
      {
        reportId,
        storagePath: signed.storagePath,
        signedUrl: signed.signedUrl,
        token: signed.token,
        safeFileName,
        maxBytes: MAX_PDF_BYTES,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const status =
      err instanceof AuthError ? err.statusCode : err instanceof EnvConfigError ? err.statusCode : 500;
    return NextResponse.json(
      { error: sanitizeErrorMessage(err, "Unable to prepare PDF upload.") },
      { status }
    );
  }
}
