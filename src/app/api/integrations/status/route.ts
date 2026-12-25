import { NextResponse } from "next/server";
import { getIntegrationsStatus } from "@/lib/integrations-status";
import { sanitizeErrorMessage } from "@/lib/env";
import { AuthError, requireStaffRole, STAFF_ROLES } from "@/lib/auth";

export async function GET() {
  try {
    await requireStaffRole(STAFF_ROLES);
    const report = await getIntegrationsStatus({ verifyLiveConnections: false });
    return NextResponse.json(report, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    const status = err instanceof AuthError ? err.statusCode : 500;
    return NextResponse.json(
      { error: sanitizeErrorMessage(err, "Unable to read integration status.") },
      { status }
    );
  }
}

export async function POST() {
  try {
    await requireStaffRole(STAFF_ROLES);
    const report = await getIntegrationsStatus({ verifyLiveConnections: true });
    return NextResponse.json(report, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    const status = err instanceof AuthError ? err.statusCode : 500;
    return NextResponse.json(
      { error: sanitizeErrorMessage(err, "Unable to verify integrations.") },
      { status }
    );
  }
}
