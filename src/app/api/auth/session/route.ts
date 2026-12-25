import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedActor } from "@/lib/auth";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { EnvConfigError, getServerEnv, sanitizeErrorMessage } from "@/lib/env";

const SignInSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

export async function GET() {
  try {
    const env = getServerEnv();
    const actor = await getAuthenticatedActor();
    return NextResponse.json(
      {
        authenticated: Boolean(actor),
        demoMode: env.DEMO_MODE,
        actor,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const status = err instanceof EnvConfigError ? err.statusCode : 500;
    return NextResponse.json(
      { error: sanitizeErrorMessage(err, "Failed to inspect session.") },
      { status }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = SignInSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Valid email and password are required." },
        { status: 400 }
      );
    }

    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: parsed.data.email,
      password: parsed.data.password,
    });

    if (error || !data.user) {
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    const actor = await getAuthenticatedActor();
    return NextResponse.json(
      {
        authenticated: true,
        actor,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const status = err instanceof EnvConfigError ? err.statusCode : 500;
    return NextResponse.json(
      { error: sanitizeErrorMessage(err, "Sign-in failed.") },
      { status }
    );
  }
}

export async function DELETE() {
  try {
    const supabase = await createServerSupabaseClient();
    await supabase.auth.signOut();
    return NextResponse.json(
      { authenticated: false },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const status = err instanceof EnvConfigError ? err.statusCode : 500;
    return NextResponse.json(
      { error: sanitizeErrorMessage(err, "Sign-out failed.") },
      { status }
    );
  }
}
