import { NextRequest, NextResponse } from "next/server";
import {
  AuthError,
  getAuthenticatedActor,
  requirePatientReportAccess,
  STAFF_ROLES,
} from "@/lib/auth";
import { createAdminSupabaseClient } from "@/lib/supabase/server";
import { createSignedReportUrl } from "@/lib/storage";
import { EnvConfigError, sanitizeErrorMessage } from "@/lib/env";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: reportId } = await context.params;
    const kind = req.nextUrl.searchParams.get("kind") === "explained" ? "explained" : "original";

    const actor = await getAuthenticatedActor();
    if (!actor) {
      throw new AuthError("Authentication required to retrieve report files.", 401, "AUTH_REQUIRED");
    }

    const admin = createAdminSupabaseClient();
    const isStaff = actor.roles.some((r) => STAFF_ROLES.includes(r));

    let storagePath: string | null = null;
    let sha256: string | null = null;
    let patientId: string;
    let fileName = "report.pdf";

    if (isStaff) {
      const { data: report } = await admin
        .from("laboratory_reports")
        .select("patient_id,file_sha256,original_storage_path, explained_storage_path, original_file_name, report_code")
        .eq("id", reportId)
        .maybeSingle();

      if (!report) {
        return NextResponse.json({ error: "Report not found." }, { status: 404 });
      }
      sha256 = report.file_sha256;
      patientId = report.patient_id;
      storagePath =
        kind === "explained" ? report.explained_storage_path : report.original_storage_path;
      fileName =
        kind === "explained"
          ? `${report.report_code}_AMG_Explained.pdf`
          : report.original_file_name;
    } else {
      // Strict patient authorization: must own the report AND report must be approved/released
      const { report } = await requirePatientReportAccess(reportId);
      sha256 = report.file_sha256;
      patientId = report.patient_id;
      storagePath =
        kind === "explained" ? report.explained_storage_path : report.original_storage_path;
      fileName =
        kind === "explained"
          ? `${report.report_code}_AMG_Explained.pdf`
          : report.original_file_name;
    }

    if (!storagePath) {
      return NextResponse.json(
        { error: `No ${kind} PDF is stored for this report yet.` },
        { status: 404 }
      );
    }

    const prefix = [kind === "original" ? "originals" : "explained",patientId,reportId,""].join("/");
    if (!storagePath.startsWith(prefix) || storagePath.slice(prefix.length).includes("/")) {
      return NextResponse.json({error:"Report artifact binding is invalid."},{status:409});
    }
    const signed = await createSignedReportUrl(admin, storagePath, 300);
    return NextResponse.json(
      {
        kind,
        fileName,
        sha256: kind === "original" ? sha256 : null,
        signedUrl: signed.signedUrl,
        expiresInSeconds: signed.expiresInSeconds,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const status =
      err instanceof AuthError ? err.statusCode : err instanceof EnvConfigError ? err.statusCode : 500;
    return NextResponse.json(
      { error: sanitizeErrorMessage(err, "Unable to generate signed report URL.") },
      { status }
    );
  }
}
