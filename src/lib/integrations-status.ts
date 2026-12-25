import {
  getServerEnv,
  isPlaceholderValue,
  isValidGeminiKey,
  isValidOpenAiKey,
  isValidSecret,
  isValidUrl,
  resolveAiConfiguration,
  ServerEnv,
} from "@/lib/env";

if (typeof window !== "undefined") {
  throw new Error(
    "Security violation: src/lib/integrations-status.ts is a server-only module."
  );
}

export type IntegrationStatusState =
  | "not_configured"
  | "configured_unverified"
  | "connected_verified"
  | "connection_failed"
  | "demonstration_mode"
  | "not_implemented";

export const INTEGRATION_STATUS_LABELS: Record<IntegrationStatusState, string> = {
  not_configured: "Not configured",
  configured_unverified: "Configured but unverified",
  connected_verified: "Connected and verified",
  connection_failed: "Connection failed",
  demonstration_mode: "Demonstration mode",
  not_implemented: "Not implemented",
};

export interface IntegrationStatusItem {
  id: string;
  name: string;
  category:
    | "application"
    | "database"
    | "ai"
    | "ocr"
    | "whatsapp"
    | "sms"
    | "email"
    | "security";
  implemented: boolean;
  status: IntegrationStatusState;
  statusLabel: string;
  requiredVars: string[];
  missingVars: string[];
  invalidVars: string[];
  message: string;
  lastVerifiedAt?: string;
}

export interface IntegrationsStatusReport {
  demoMode: boolean;
  nodeEnv: ServerEnv["NODE_ENV"];
  appName: string;
  appUrl: string;
  warnings: string[];
  integrations: IntegrationStatusItem[];
}

function makeItem(
  partial: Omit<IntegrationStatusItem, "statusLabel">
): IntegrationStatusItem {
  return {
    ...partial,
    statusLabel: INTEGRATION_STATUS_LABELS[partial.status],
  };
}

async function probeSupabase(env: ServerEnv): Promise<{ ok: boolean; message: string }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const authRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/health`, {
      method: "GET",
      headers: { apikey: env.SUPABASE_PUBLIC_KEY },
      signal: controller.signal,
    });
    if (!authRes.ok) {
      return {
        ok: false,
        message: `Supabase Auth health probe failed with HTTP ${authRes.status}.`,
      };
    }

    const storageRes = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/bucket/lab-reports`, {
      method: "GET",
      headers: {
        apikey: env.SUPABASE_PRIVILEGED_KEY,
        Authorization: `Bearer ${env.SUPABASE_PRIVILEGED_KEY}`,
      },
      signal: controller.signal,
    });
    if (!storageRes.ok) {
      return {
        ok: false,
        message: `Supabase Storage verification failed with HTTP ${storageRes.status}. Verify private bucket "lab-reports" and privileged key.`,
      };
    }
    const bucket = (await storageRes.json()) as { public?: boolean };
    if (bucket.public) {
      return {
        ok: false,
        message: 'Security check failed: storage bucket "lab-reports" must remain private.',
      };
    }

    return {
      ok: true,
      message: `Verified live Supabase connectivity (Auth healthy, private bucket "lab-reports" active, key mode: ${env.SUPABASE_KEY_FORMAT}).`,
    };
  } catch {
    return {
      ok: false,
      message: "Unable to reach Supabase project during live verification probe.",
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function probeGemini(apiKey: string, model: string): Promise<{ ok: boolean; message: string }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}?key=${encodeURIComponent(apiKey)}`,
      { method: "GET", signal: controller.signal }
    );
    if (res.ok) {
      return { ok: true, message: `Verified live connectivity with Google Gemini API (model: ${model}).` };
    }
    return {
      ok: false,
      message: `Gemini verification failed with HTTP ${res.status}. Check GEMINI_API_KEY and GEMINI_MODEL.`,
    };
  } catch {
    return {
      ok: false,
      message: "Unable to reach Google Gemini API during verification probe.",
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function probeOpenAi(apiKey: string): Promise<{ ok: boolean; message: string }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch("https://api.openai.com/v1/models", {
      method: "GET",
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      signal: controller.signal,
    });
    if (res.ok) {
      return { ok: true, message: "Verified live connectivity with OpenAI API." };
    }
    return {
      ok: false,
      message: `OpenAI verification failed with HTTP ${res.status}. Check API key validity and permissions.`,
    };
  } catch {
    return {
      ok: false,
      message: "Unable to reach OpenAI API during verification probe.",
    };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Evaluates all external service integrations without ever exposing secret values.
 * Never reports an integration as "connected_verified" merely because an API key is present.
 */
export async function getIntegrationsStatus(options?: {
  verifyLiveConnections?: boolean;
}): Promise<IntegrationsStatusReport> {
  const env = getServerEnv();
  const verify = Boolean(options?.verifyLiveConnections);
  const integrations: IntegrationStatusItem[] = [];

  // 1. Supabase (Database, Auth & Private Storage — Implemented)
  {
    const requiredVars = [
      "NEXT_PUBLIC_SUPABASE_URL",
      "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY | NEXT_PUBLIC_SUPABASE_ANON_KEY",
      "SUPABASE_SECRET_KEY | SUPABASE_SERVICE_ROLE_KEY",
    ];
    const missingVars: string[] = [];
    const invalidVars: string[] = [];

    if (!env.NEXT_PUBLIC_SUPABASE_URL) missingVars.push("NEXT_PUBLIC_SUPABASE_URL");
    else if (!isValidUrl(env.NEXT_PUBLIC_SUPABASE_URL))
      invalidVars.push("NEXT_PUBLIC_SUPABASE_URL");

    if (!env.SUPABASE_PUBLIC_KEY) {
      missingVars.push("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY | NEXT_PUBLIC_SUPABASE_ANON_KEY");
    } else if (isPlaceholderValue(env.SUPABASE_PUBLIC_KEY)) {
      invalidVars.push("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY | NEXT_PUBLIC_SUPABASE_ANON_KEY");
    }

    if (!env.SUPABASE_PRIVILEGED_KEY) {
      missingVars.push("SUPABASE_SECRET_KEY | SUPABASE_SERVICE_ROLE_KEY");
    } else if (isPlaceholderValue(env.SUPABASE_PRIVILEGED_KEY)) {
      invalidVars.push("SUPABASE_SECRET_KEY | SUPABASE_SERVICE_ROLE_KEY");
    }

    let status: IntegrationStatusState;
    let message: string;
    let lastVerifiedAt: string | undefined;

    if (missingVars.length === requiredVars.length) {
      status = "not_configured";
      message = "Supabase credentials are not configured.";
    } else if (missingVars.length > 0 || invalidVars.length > 0) {
      status = "connection_failed";
      message = "Supabase credentials are incomplete or invalid.";
    } else if (verify) {
      const probe = await probeSupabase(env);
      status = probe.ok ? "connected_verified" : "connection_failed";
      message = probe.message;
      lastVerifiedAt = new Date().toISOString();
    } else {
      status = "configured_unverified";
      message = `Supabase credentials configured (key mode: ${env.SUPABASE_KEY_FORMAT}). Run live verification to confirm connectivity.`;
    }

    integrations.push(
      makeItem({
        id: "supabase",
        name: "Supabase (Database, Auth & Storage)",
        category: "database",
        implemented: true,
        status,
        requiredVars,
        missingVars,
        invalidVars,
        message,
        lastVerifiedAt,
      })
    );
  }

  // 2. AI Explanation Engine — OpenAI (Implemented)
  {
    const aiRes = resolveAiConfiguration(env);
    const requiredVars = ["OPENAI_API_KEY"];
    const missingVars: string[] = env.OPENAI_API_KEY ? [] : ["OPENAI_API_KEY"];
    const invalidVars: string[] =
      env.OPENAI_API_KEY && !isValidOpenAiKey(env.OPENAI_API_KEY)
        ? ["OPENAI_API_KEY"]
        : [];

    let status: IntegrationStatusState;
    let message: string;
    let lastVerifiedAt: string | undefined;

    if (aiRes.mode === "live_openai") {
      if (verify) {
        const probe = await probeOpenAi(env.OPENAI_API_KEY);
        status = probe.ok ? "connected_verified" : "connection_failed";
        message = probe.message;
        lastVerifiedAt = new Date().toISOString();
      } else {
        status = "configured_unverified";
        message = `OpenAI key is configured (model: ${env.OPENAI_MODEL}). Run live verification to confirm connectivity.`;
      }
    } else if (aiRes.mode === "demonstration") {
      status = "demonstration_mode";
      message =
        "Running in deterministic Demonstration Mode. Set AI_PROVIDER=openai and OPENAI_API_KEY for live explanations.";
    } else if (aiRes.provider === "openai" || invalidVars.length > 0) {
      status = "connection_failed";
      message = aiRes.error || "OpenAI configuration is incomplete or invalid.";
    } else {
      status = "not_configured";
      message = "OpenAI API key is not configured.";
    }

    integrations.push(
      makeItem({
        id: "ai_openai",
        name: "AI Explanation Engine (OpenAI)",
        category: "ai",
        implemented: true,
        status,
        requiredVars,
        missingVars,
        invalidVars,
        message,
        lastVerifiedAt,
      })
    );
  }

  // 3. AI Explanation Engine — Google Gemini (Implemented)
  {
    const aiRes = resolveAiConfiguration(env);
    const requiredVars = ["GEMINI_API_KEY"];
    const missingVars = env.GEMINI_API_KEY ? [] : ["GEMINI_API_KEY"];
    const invalidVars =
      env.GEMINI_API_KEY && !isValidGeminiKey(env.GEMINI_API_KEY)
        ? ["GEMINI_API_KEY"]
        : [];

    let status: IntegrationStatusState;
    let message: string;
    let lastVerifiedAt: string | undefined;

    if (aiRes.mode === "live_gemini") {
      if (verify) {
        const probe = await probeGemini(env.GEMINI_API_KEY, env.GEMINI_MODEL);
        status = probe.ok ? "connected_verified" : "connection_failed";
        message = probe.message;
        lastVerifiedAt = new Date().toISOString();
      } else {
        status = "configured_unverified";
        message = `Gemini key is configured as active primary provider (model: ${env.GEMINI_MODEL}). Run live verification to confirm connectivity.`;
      }
    } else if (env.GEMINI_API_KEY && invalidVars.length === 0) {
      status = "configured_unverified";
      message = `GEMINI_API_KEY is configured (model: ${env.GEMINI_MODEL}), currently inactive because AI_PROVIDER=${env.AI_PROVIDER || "auto"}.`;
    } else if (invalidVars.length > 0 || aiRes.provider === "gemini") {
      status = "connection_failed";
      message = aiRes.error || "Gemini configuration is incomplete or invalid.";
    } else {
      status = "not_configured";
      message = "Gemini API key is not configured.";
    }

    integrations.push(
      makeItem({
        id: "ai_gemini",
        name: "AI Explanation Engine (Google Gemini)",
        category: "ai",
        implemented: true,
        status,
        requiredVars,
        missingVars,
        invalidVars,
        message,
        lastVerifiedAt,
      })
    );
  }

  // 4. Local PDF.js & Tesseract.js OCR Engine (Implemented)
  {
    integrations.push(
      makeItem({
        id: "ocr",
        name: "PDF & Local OCR Engine (PDF.js + Tesseract.js)",
        category: "ocr",
        implemented: true,
        status: "connected_verified",
        requiredVars: [],
        missingVars: [],
        invalidVars: [],
        message:
          "Local PDF.js text extraction and Tesseract.js OCR with automatic scanned-page detection are active. No external OCR API key or subscription required.",
      })
    );
  }

  // 5. WhatsApp Business Cloud API (Reserved / Not implemented)
  {
    const requiredVars = ["WHATSAPP_API_TOKEN", "WHATSAPP_PHONE_NUMBER_ID"];
    const missingVars = requiredVars.filter((k) => !env[k as keyof ServerEnv]);
    const invalidVars =
      env.WHATSAPP_API_TOKEN && isPlaceholderValue(env.WHATSAPP_API_TOKEN)
        ? ["WHATSAPP_API_TOKEN"]
        : [];

    integrations.push(
      makeItem({
        id: "whatsapp",
        name: "WhatsApp Business Cloud API",
        category: "whatsapp",
        implemented: false,
        status: "not_implemented",
        requiredVars,
        missingVars,
        invalidVars,
        message:
          "WhatsApp delivery adapter is not yet implemented. Dispatches in Demonstration Mode are simulated.",
      })
    );
  }

  // 6. SMS & Patient OTP Verification (Twilio / MSG91 — Reserved / Not implemented)
  {
    const isMsg91 = env.SMS_PROVIDER === "msg91";
    const requiredVars = isMsg91
      ? ["MSG91_AUTH_KEY", "MSG91_TEMPLATE_ID", "MSG91_SENDER_ID"]
      : ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_PHONE_NUMBER"];
    const missingVars = requiredVars.filter((k) => !env[k as keyof ServerEnv]);
    const invalidVars: string[] = [];

    if (
      !isMsg91 &&
      env.TWILIO_ACCOUNT_SID &&
      (!env.TWILIO_ACCOUNT_SID.startsWith("AC") || isPlaceholderValue(env.TWILIO_ACCOUNT_SID))
    ) {
      invalidVars.push("TWILIO_ACCOUNT_SID");
    }

    integrations.push(
      makeItem({
        id: "sms_otp",
        name: "SMS & Patient OTP Verification",
        category: "sms",
        implemented: false,
        status: "not_implemented",
        requiredVars,
        missingVars,
        invalidVars,
        message:
          "Live SMS/OTP provider (Twilio or MSG91) is not yet implemented. Patient portal uses isolated Demonstration Mode OTP.",
      })
    );
  }

  // 7. Email Delivery — Resend (Reserved / Not implemented)
  {
    const requiredVars = ["RESEND_API_KEY", "EMAIL_FROM"];
    const missingVars = requiredVars.filter((k) => !env[k as keyof ServerEnv]);
    const invalidVars =
      env.RESEND_API_KEY &&
      (!env.RESEND_API_KEY.startsWith("re_") || isPlaceholderValue(env.RESEND_API_KEY))
        ? ["RESEND_API_KEY"]
        : [];

    integrations.push(
      makeItem({
        id: "email_resend",
        name: "Email Delivery (Resend)",
        category: "email",
        implemented: false,
        status: "not_implemented",
        requiredVars,
        missingVars,
        invalidVars,
        message:
          "Live Resend email delivery adapter is not yet implemented. Dispatches in Demonstration Mode are simulated.",
      })
    );
  }

  // 8. Security & Secure Report Access (Active validation)
  {
    const requiredVars = ["REPORT_LINK_SECRET", "SESSION_SECRET"];
    const missingVars: string[] = [];
    const invalidVars: string[] = [];

    if (!env.REPORT_LINK_SECRET) missingVars.push("REPORT_LINK_SECRET");
    else if (!isValidSecret(env.REPORT_LINK_SECRET, 32))
      invalidVars.push("REPORT_LINK_SECRET");

    if (!env.SESSION_SECRET) missingVars.push("SESSION_SECRET");
    else if (!isValidSecret(env.SESSION_SECRET, 32))
      invalidVars.push("SESSION_SECRET");

    let status: IntegrationStatusState;
    let message: string;

    if (missingVars.length === requiredVars.length) {
      status = "not_configured";
      message = "Local cryptographic secrets are not configured.";
    } else if (missingVars.length > 0 || invalidVars.length > 0) {
      status = "connection_failed";
      message =
        "Security secrets are incomplete or below the 32-character minimum requirement.";
    } else if (env.DEMO_MODE) {
      status = "demonstration_mode";
      message = `Cryptographic secrets configured (link expiry: ${env.REPORT_LINK_EXPIRY_HOURS}h, OTP expiry: ${env.OTP_EXPIRY_MINUTES}m, max attempts: ${env.OTP_MAX_ATTEMPTS}). Running in Demonstration Mode.`;
    } else {
      status = "configured_unverified";
      message = `Cryptographic secrets configured (link expiry: ${env.REPORT_LINK_EXPIRY_HOURS}h, OTP expiry: ${env.OTP_EXPIRY_MINUTES}m, max attempts: ${env.OTP_MAX_ATTEMPTS}).`;
    }

    integrations.push(
      makeItem({
        id: "security",
        name: "Security & Secure Report Access",
        category: "security",
        implemented: true,
        status,
        requiredVars,
        missingVars,
        invalidVars,
        message,
      })
    );
  }

  return {
    demoMode: env.DEMO_MODE,
    nodeEnv: env.NODE_ENV,
    appName: env.NEXT_PUBLIC_APP_NAME,
    appUrl: env.NEXT_PUBLIC_APP_URL,
    warnings: env.warnings,
    integrations,
  };
}
