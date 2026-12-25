import { NextRequest, NextResponse } from "next/server";
import { LabReport } from "@/types/lab";
import { generateReportExplanation } from "@/lib/ai-engine";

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

    const result = await generateReportExplanation(body.report);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "AI explanation failed." },
      { status: 500 }
    );
  }
}
