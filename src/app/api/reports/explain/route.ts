import { NextRequest, NextResponse } from "next/server";
import { LabReport } from "@/types/lab";
import { generateReportExplanation } from "@/lib/ai-engine";
import {
  assertDemoDataIsolation,
  getServerEnv,
  EnvConfigError,
  sanitizeErrorMessage,
} from "@/lib/env";

// Simple in-memory rate limiter for API protection
const requestCounts = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = requestCounts.get(ip);
  if (!entry || entry.resetAt < now) {
    requestCounts.set(ip, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (entry.count >= 30) return false;
  entry.count += 1;
  return true;
}

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for") || "local";
  if (!checkRateLimit(ip)) {
    return NextResponse.json(
      { error: "Rate limit exceeded. Please wait a moment." },
      { status: 429 }
    );
  }

  try {
    const body = (await req.json()) as { report?: LabReport };
    if (!body.report || !Array.isArray(body.report.tests)) {
      return NextResponse.json(
        { error: "Valid laboratory report payload is required." },
        { status: 400 }
      );
    }

    if (!getServerEnv().DEMO_MODE || body.report.isDemoData !== true) return NextResponse.json({error:"Use the authenticated report endpoint."},{status:403});
    assertDemoDataIsolation({
      isDemoData: body.report.isDemoData,
      context: "report explanation",
    });

    // MANDATORY SAFETY GATE: Prevent AI explanation generation until staff verification is completed
    const unverifiedCount = body.report.tests.filter((t) => !t.verifiedByStaff).length;
    if (body.report.tests.length === 0 || unverifiedCount > 0) {
      return NextResponse.json(
        {
          error: `Extraction verification required: ${unverifiedCount} test marker(s) must be verified by staff before generating AI explanations.`,
          code: "VERIFICATION_REQUIRED",
        },
        { status: 409 }
      );
    }

    if (body.report.patientIdentityVerified === false) {
      return NextResponse.json(
        {
          error:
            "Patient identity confirmation required before generating AI explanations.",
          code: "PATIENT_IDENTITY_UNVERIFIED",
        },
        { status: 409 }
      );
    }

    const result = await generateReportExplanation(body.report);
    return NextResponse.json(result);
  } catch (err) {
    const status = err instanceof EnvConfigError ? err.statusCode : 500;
    return NextResponse.json(
      { error: sanitizeErrorMessage(err, "AI explanation failed.") },
      { status }
    );
  }
}
