import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  AuthError,
  RELEASED_REPORT_STATUSES,
  requireStaffRole,
  STAFF_ROLES,
} from "@/lib/auth";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { loadReportByIdFromDb, recordDeliveryInDb } from "@/lib/supabase/repository";
import { EnvConfigError, getServerEnv, sanitizeErrorMessage } from "@/lib/env";

const DeliverSchema = z.object({
  channel: z.enum(["whatsapp", "sms", "email", "secure_link"]).default("whatsapp"),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireStaffRole(STAFF_ROLES);
    const { id: reportId } = await context.params;
    const body = await req.json().catch(() => ({}));
    const parsed = DeliverSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid delivery channel." }, { status: 400 });
    }

    const supabase = await createServerSupabaseClient();
    const report = await loadReportByIdFromDb(supabase, reportId);
    if (!report) {
      return NextResponse.json({ error: "Report not found." }, { status: 404 });
    }

    if (!(RELEASED_REPORT_STATUSES as readonly string[]).includes(report.status)) {
      return NextResponse.json(
        { error: "Report must be approved by an authorized reviewer before delivery." },
        { status: 403 }
      );
    }

    const { data: patient } = await supabase
      .from("patients")
      .select("phone, email")
      .eq("id", report.patientId)
      .single();

    const recipientMasked =
      parsed.data.channel === "email"
        ? (patient?.email || "patient@demo.invalid").replace(/(.{1}).+(@.+)/, "$1***$2")
        : (patient?.phone || "+91 00000 00000").replace(/\d(?=\d{4})/g, "•");

    const env = getServerEnv();
    const delivery = await recordDeliveryInDb(supabase, {
      reportId: report.id,
      patientId: report.patientId,
      channel: parsed.data.channel,
      recipientMasked,
      expiryHours: env.REPORT_LINK_EXPIRY_HOURS,
      actorUserId: actor.userId,
      actorRole: actor.roles[0] || "laboratory_staff",
    });

    return NextResponse.json({
      deliveryId: delivery.deliveryId,
      channel: parsed.data.channel,
      status: "simulated_sent",
      isSimulated: true,
      expiresAt: delivery.expiresAt,
      note: "External WhatsApp/SMS/Email messaging remains simulated until provider credentials and runtime adapter are configured.",
    });
  } catch (err) {
    const status =
      err instanceof AuthError ? err.statusCode : err instanceof EnvConfigError ? err.statusCode : 500;
    return NextResponse.json(
      { error: sanitizeErrorMessage(err, "Unable to record delivery.") },
      { status }
    );
  }
}
