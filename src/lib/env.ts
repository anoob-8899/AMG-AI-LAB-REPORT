import { z } from "zod";

if (typeof window !== "undefined") {
  throw new Error(
    "Security violation: src/lib/env.ts is a server-only module and must never be imported in client-side code."
  );
}

export class EnvConfigError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, code = "ENV_CONFIGURATION_ERROR", statusCode = 500) {
    super(message);
    this.name = "EnvConfigError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

const PLACEHOLDER_PATTERNS = [
  /^change[-_ ]?this/i,
  /^your[-_ ]/i,
  /^replace[-_ ]/i,
  /^placeholder/i,
  /^example/i,
  /^xxx+$/i,
  /^sk-xxx/i,
  /^test[-_ ]?key$/i,
];

function clean(value: string | undefined): string {
  return (value ?? "").trim();
}

export function isPlaceholderValue(value: string): boolean {
  const v = clean(value);
  if (!v) return false;
  return PLACEHOLDER_PATTERNS.some((re) => re.test(v));
}

function parseBool(value: string | undefined, defaultValue: boolean): boolean {
  const v = clean(value).toLowerCase();
  if (v === "true" || v === "1" || v === "yes") return true;
  if (v === "false" || v === "0" || v === "no") return false;
  return defaultValue;
}

function parsePositiveInt(
  value: string | undefined,
  defaultValue: number,
  min: number,
  max: number
): number {
  const v = clean(value);
  if (!v) return defaultValue;
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) return defaultValue;
  return n;
}

const AiProviderEnum = z.enum(["", "openai", "gemini"]);
const SmsProviderEnum = z.enum(["", "twilio", "msg91"]);

export interface ServerEnv {
  NODE_ENV: "development" | "test" | "production";

  // 01. Application Configuration [ACTIVE]
  NEXT_PUBLIC_APP_NAME: string;
  NEXT_PUBLIC_APP_URL: string;
  DEMO_MODE: boolean;

  // 02. Supabase [ACTIVE — supports both newer publishable/secret and legacy anon/service_role keys]
  NEXT_PUBLIC_SUPABASE_URL: string;
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: string;
  NEXT_PUBLIC_SUPABASE_ANON_KEY: string;
  SUPABASE_SECRET_KEY: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  SUPABASE_PUBLIC_KEY: string;
  SUPABASE_PRIVILEGED_KEY: string;
  SUPABASE_KEY_FORMAT: "publishable_secret" | "legacy_jwt" | "mixed" | "none";

  // 03. AI Provider [OPENAI: ACTIVE | GEMINI: RESERVED]
  AI_PROVIDER: "" | "openai" | "gemini";
  OPENAI_API_KEY: string;
  OPENAI_MODEL: string;
  GEMINI_API_KEY: string;
  GEMINI_MODEL: string;

  // 04. OCR [RESERVED]
  OCR_PROVIDER: string;
  OCR_API_KEY: string;
  GOOGLE_CLOUD_PROJECT_ID: string;
  GOOGLE_APPLICATION_CREDENTIALS: string;

  // 05. WhatsApp Business Cloud API [RESERVED]
  WHATSAPP_API_TOKEN: string;
  WHATSAPP_PHONE_NUMBER_ID: string;
  WHATSAPP_BUSINESS_ACCOUNT_ID: string;
  WHATSAPP_VERIFY_TOKEN: string;
  WHATSAPP_APP_SECRET: string;
  WHATSAPP_TEMPLATE_NAME: string;
  WHATSAPP_TEMPLATE_LANGUAGE: string;

  // 06. SMS & Patient OTP [RESERVED]
  SMS_PROVIDER: "" | "twilio" | "msg91";
  TWILIO_ACCOUNT_SID: string;
  TWILIO_AUTH_TOKEN: string;
  TWILIO_PHONE_NUMBER: string;
  TWILIO_VERIFY_SERVICE_SID: string;
  MSG91_AUTH_KEY: string;
  MSG91_TEMPLATE_ID: string;
  MSG91_SENDER_ID: string;

  // 07. Email Delivery [RESERVED]
  RESEND_API_KEY: string;
  EMAIL_FROM: string;
  EMAIL_REPLY_TO: string;

  // 08. Security & Secure Report Access [ACTIVE]
  REPORT_LINK_SECRET: string;
  SESSION_SECRET: string;
  REPORT_LINK_EXPIRY_HOURS: number;
  OTP_EXPIRY_MINUTES: number;
  OTP_MAX_ATTEMPTS: number;

  // Validation diagnostics (never contains secret values)
  warnings: string[];
}

export function getServerEnv(): ServerEnv {
  const warnings: string[] = [];
  const rawNodeEnv = process.env.NODE_ENV;
  const NODE_ENV: ServerEnv["NODE_ENV"] =
    rawNodeEnv === "production" || rawNodeEnv === "test" ? rawNodeEnv : "development";

  const rawAppUrl = clean(process.env.NEXT_PUBLIC_APP_URL) || "http://localhost:3000";
  let NEXT_PUBLIC_APP_URL = "http://localhost:3000";
  try {
    const parsed = new URL(rawAppUrl);
    NEXT_PUBLIC_APP_URL = parsed.origin;
  } catch {
    warnings.push("NEXT_PUBLIC_APP_URL is not a valid URL; falling back to http://localhost:3000.");
  }

  const rawAiProvider = clean(process.env.AI_PROVIDER).toLowerCase();
  const aiProviderParsed = AiProviderEnum.safeParse(rawAiProvider);
  if (!aiProviderParsed.success) {
    warnings.push(
      `AI_PROVIDER has unsupported value "${rawAiProvider}". Expected "openai", "gemini", or empty.`
    );
  }

  const rawSmsProvider = clean(process.env.SMS_PROVIDER).toLowerCase();
  const smsProviderParsed = SmsProviderEnum.safeParse(rawSmsProvider);
  if (!smsProviderParsed.success) {
    warnings.push(
      `SMS_PROVIDER has unsupported value "${rawSmsProvider}". Expected "twilio", "msg91", or empty.`
    );
  }

  // Default DEMO_MODE to true when unset so local/preview demonstration mode remains functional
  const DEMO_MODE = parseBool(process.env.DEMO_MODE, true);

  const supabaseUrl = clean(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const supabasePublishableKey = clean(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
  const supabaseAnonKey = clean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const supabaseSecretKey = clean(process.env.SUPABASE_SECRET_KEY);
  const supabaseServiceRoleKey = clean(process.env.SUPABASE_SERVICE_ROLE_KEY);

  const supabasePublicKey = supabasePublishableKey || supabaseAnonKey;
  const supabasePrivilegedKey = supabaseSecretKey || supabaseServiceRoleKey;

  let supabaseKeyFormat: ServerEnv["SUPABASE_KEY_FORMAT"] = "none";
  if (supabasePublishableKey && supabaseSecretKey) {
    supabaseKeyFormat = "publishable_secret";
  } else if (supabaseAnonKey && supabaseServiceRoleKey) {
    supabaseKeyFormat = "legacy_jwt";
  } else if (supabasePublicKey || supabasePrivilegedKey) {
    supabaseKeyFormat = "mixed";
  }

  return {
    NODE_ENV,
    NEXT_PUBLIC_APP_NAME: clean(process.env.NEXT_PUBLIC_APP_NAME) || "AMG Labs",
    NEXT_PUBLIC_APP_URL,
    DEMO_MODE,

    NEXT_PUBLIC_SUPABASE_URL: supabaseUrl,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: supabasePublishableKey,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: supabaseAnonKey,
    SUPABASE_SECRET_KEY: supabaseSecretKey,
    SUPABASE_SERVICE_ROLE_KEY: supabaseServiceRoleKey,
    SUPABASE_PUBLIC_KEY: supabasePublicKey,
    SUPABASE_PRIVILEGED_KEY: supabasePrivilegedKey,
    SUPABASE_KEY_FORMAT: supabaseKeyFormat,

    AI_PROVIDER: aiProviderParsed.success ? aiProviderParsed.data : "",
    OPENAI_API_KEY: clean(process.env.OPENAI_API_KEY),
    OPENAI_MODEL: clean(process.env.OPENAI_MODEL) || "gpt-4o-mini",
    GEMINI_API_KEY: clean(process.env.GEMINI_API_KEY),
    GEMINI_MODEL: clean(process.env.GEMINI_MODEL) || "gemini-3.1-flash-lite",

    OCR_PROVIDER: clean(process.env.OCR_PROVIDER).toLowerCase(),
    OCR_API_KEY: clean(process.env.OCR_API_KEY),
    GOOGLE_CLOUD_PROJECT_ID: clean(process.env.GOOGLE_CLOUD_PROJECT_ID),
    GOOGLE_APPLICATION_CREDENTIALS: clean(process.env.GOOGLE_APPLICATION_CREDENTIALS),

    WHATSAPP_API_TOKEN: clean(process.env.WHATSAPP_API_TOKEN),
    WHATSAPP_PHONE_NUMBER_ID: clean(process.env.WHATSAPP_PHONE_NUMBER_ID),
    WHATSAPP_BUSINESS_ACCOUNT_ID: clean(process.env.WHATSAPP_BUSINESS_ACCOUNT_ID),
    WHATSAPP_VERIFY_TOKEN: clean(process.env.WHATSAPP_VERIFY_TOKEN),
    WHATSAPP_APP_SECRET: clean(process.env.WHATSAPP_APP_SECRET),
    WHATSAPP_TEMPLATE_NAME: clean(process.env.WHATSAPP_TEMPLATE_NAME),
    WHATSAPP_TEMPLATE_LANGUAGE: clean(process.env.WHATSAPP_TEMPLATE_LANGUAGE) || "en",

    SMS_PROVIDER: smsProviderParsed.success ? smsProviderParsed.data : "",
    TWILIO_ACCOUNT_SID: clean(process.env.TWILIO_ACCOUNT_SID),
    TWILIO_AUTH_TOKEN: clean(process.env.TWILIO_AUTH_TOKEN),
    TWILIO_PHONE_NUMBER: clean(process.env.TWILIO_PHONE_NUMBER),
    TWILIO_VERIFY_SERVICE_SID: clean(process.env.TWILIO_VERIFY_SERVICE_SID),
    MSG91_AUTH_KEY: clean(process.env.MSG91_AUTH_KEY),
    MSG91_TEMPLATE_ID: clean(process.env.MSG91_TEMPLATE_ID),
    MSG91_SENDER_ID: clean(process.env.MSG91_SENDER_ID),

    RESEND_API_KEY: clean(process.env.RESEND_API_KEY),
    EMAIL_FROM: clean(process.env.EMAIL_FROM),
    EMAIL_REPLY_TO: clean(process.env.EMAIL_REPLY_TO),

    REPORT_LINK_SECRET: clean(process.env.REPORT_LINK_SECRET),
    SESSION_SECRET: clean(process.env.SESSION_SECRET),
    REPORT_LINK_EXPIRY_HOURS: parsePositiveInt(process.env.REPORT_LINK_EXPIRY_HOURS, 24, 1, 720),
    OTP_EXPIRY_MINUTES: parsePositiveInt(process.env.OTP_EXPIRY_MINUTES, 5, 1, 60),
    OTP_MAX_ATTEMPTS: parsePositiveInt(process.env.OTP_MAX_ATTEMPTS, 5, 1, 10),

    warnings,
  };
}

export function isValidUrl(value: string): boolean {
  if (!value) return false;
  try {
    const u = new URL(value);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

export function isValidSecret(value: string, minLength = 32): boolean {
  return value.length >= minLength && !isPlaceholderValue(value);
}

export function isValidOpenAiKey(value: string): boolean {
  return value.length >= 20 && value.startsWith("sk-") && !isPlaceholderValue(value);
}

export function isValidGeminiKey(value: string): boolean {
  return (
    value.length >= 20 &&
    (value.startsWith("AIza") || value.startsWith("AQ.")) &&
    !isPlaceholderValue(value)
  );
}

export interface AiResolution {
  mode: "live_openai" | "live_gemini" | "demonstration" | "misconfigured";
  provider: "openai" | "gemini" | "none";
  error?: string;
}

/**
 * Resolves whether AI report explanations should run against a live provider,
 * run in Demonstration Mode, or fail with a clear configuration error.
 * Partial or invalid credentials never silently degrade to simulated responses
 * or cross-fallback to another provider.
 */
export function resolveAiConfiguration(env: ServerEnv = getServerEnv()): AiResolution {
  const rawProvider = clean(process.env.AI_PROVIDER).toLowerCase();

  if (rawProvider && rawProvider !== "openai" && rawProvider !== "gemini") {
    return {
      mode: "misconfigured",
      provider: "none",
      error: `Unsupported AI_PROVIDER "${rawProvider}". Supported values: "gemini" or "openai".`,
    };
  }

  // Explicitly selected Gemini
  if (env.AI_PROVIDER === "gemini") {
    if (!env.GEMINI_API_KEY) {
      return {
        mode: "misconfigured",
        provider: "gemini",
        error: "AI_PROVIDER is set to gemini, but GEMINI_API_KEY is missing.",
      };
    }
    if (!isValidGeminiKey(env.GEMINI_API_KEY)) {
      return {
        mode: "misconfigured",
        provider: "gemini",
        error:
          "GEMINI_API_KEY appears invalid or is a placeholder. Provide a valid Google Gemini API key.",
      };
    }
    return { mode: "live_gemini", provider: "gemini" };
  }

  // Explicitly selected OpenAI
  if (env.AI_PROVIDER === "openai") {
    if (!env.OPENAI_API_KEY) {
      return {
        mode: "misconfigured",
        provider: "openai",
        error: "AI_PROVIDER is set to openai, but OPENAI_API_KEY is missing.",
      };
    }
    if (!isValidOpenAiKey(env.OPENAI_API_KEY)) {
      return {
        mode: "misconfigured",
        provider: "openai",
        error:
          "OPENAI_API_KEY appears invalid or is a placeholder. Provide a valid OpenAI API key starting with sk-.",
      };
    }
    return { mode: "live_openai", provider: "openai" };
  }

  // Auto-detect when AI_PROVIDER is blank: prefer Gemini if valid key present, else OpenAI
  if (env.GEMINI_API_KEY.length > 0) {
    if (!isValidGeminiKey(env.GEMINI_API_KEY)) {
      return {
        mode: "misconfigured",
        provider: "gemini",
        error: "GEMINI_API_KEY appears invalid or is a placeholder.",
      };
    }
    return { mode: "live_gemini", provider: "gemini" };
  }

  if (env.OPENAI_API_KEY.length > 0) {
    if (!isValidOpenAiKey(env.OPENAI_API_KEY)) {
      return {
        mode: "misconfigured",
        provider: "openai",
        error:
          "OPENAI_API_KEY appears invalid or is a placeholder. Provide a valid OpenAI API key starting with sk-.",
      };
    }
    return { mode: "live_openai", provider: "openai" };
  }

  // No live AI provider configured
  if (env.DEMO_MODE) {
    return { mode: "demonstration", provider: "none" };
  }

  return {
    mode: "misconfigured",
    provider: "none",
    error:
      "DEMO_MODE is false and no live AI provider is configured. Set AI_PROVIDER=gemini with GEMINI_API_KEY (or AI_PROVIDER=openai with OPENAI_API_KEY).",
  };
}

/**
 * Enforces fail-secure security requirements in production when DEMO_MODE is disabled.
 */
export function assertProductionSecurity(env: ServerEnv = getServerEnv()): void {
  if (env.NODE_ENV !== "production" || env.DEMO_MODE) {
    return;
  }

  const missing: string[] = [];

  if (!isValidSecret(env.REPORT_LINK_SECRET, 32)) {
    missing.push("REPORT_LINK_SECRET (minimum 32-character non-placeholder secret)");
  }
  if (!isValidSecret(env.SESSION_SECRET, 32)) {
    missing.push("SESSION_SECRET (minimum 32-character non-placeholder secret)");
  }
  if (!isValidUrl(env.NEXT_PUBLIC_SUPABASE_URL)) {
    missing.push("NEXT_PUBLIC_SUPABASE_URL");
  }
  if (!env.SUPABASE_PUBLIC_KEY || isPlaceholderValue(env.SUPABASE_PUBLIC_KEY)) {
    missing.push("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (or legacy NEXT_PUBLIC_SUPABASE_ANON_KEY)");
  }
  if (!env.SUPABASE_PRIVILEGED_KEY || isPlaceholderValue(env.SUPABASE_PRIVILEGED_KEY)) {
    missing.push("SUPABASE_SECRET_KEY (or legacy SUPABASE_SERVICE_ROLE_KEY)");
  }

  if (missing.length > 0) {
    throw new EnvConfigError(
      `Production security check failed. Missing or invalid required settings: ${missing.join(", ")}.`,
      "PRODUCTION_SECURITY_MISCONFIGURED",
      503
    );
  }
}

/**
 * Enforces strict isolation between Demonstration Mode data and live patient data.
 * Fixed demo OTPs and demo role switching can never access real patient records.
 */
export function assertDemoDataIsolation(params: {
  isDemoData?: boolean;
  context: string;
}): void {
  const env = getServerEnv();
  const recordIsDemo = params.isDemoData !== false;

  if (env.DEMO_MODE) {
    if (!recordIsDemo) {
      throw new EnvConfigError(
        `Access denied (${params.context}): real patient records cannot be accessed while DEMO_MODE is enabled.`,
        "DEMO_LIVE_ISOLATION_VIOLATION",
        403
      );
    }
    return;
  }

  // Live mode: enforce production security and reject fictional demo records
  assertProductionSecurity(env);
  if (recordIsDemo) {
    throw new EnvConfigError(
      `Access denied (${params.context}): demonstration data cannot be processed when DEMO_MODE is disabled.`,
      "DEMO_DATA_REJECTED_IN_LIVE_MODE",
      403
    );
  }
}

/**
 * Strips any server secrets or credential-like tokens from error messages
 * before returning them in API responses or logs.
 */
export function sanitizeErrorMessage(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : fallback;
  if (!raw) return fallback;

  let sanitized = raw;
  const secretEnvKeys = [
    "SUPABASE_SECRET_KEY",
    "SUPABASE_SERVICE_ROLE_KEY",
    "OPENAI_API_KEY",
    "GEMINI_API_KEY",
    "OCR_API_KEY",
    "WHATSAPP_API_TOKEN",
    "WHATSAPP_APP_SECRET",
    "WHATSAPP_VERIFY_TOKEN",
    "TWILIO_AUTH_TOKEN",
    "MSG91_AUTH_KEY",
    "RESEND_API_KEY",
    "REPORT_LINK_SECRET",
    "SESSION_SECRET",
    "VERCEL_OIDC_TOKEN",
  ];

  for (const key of secretEnvKeys) {
    const val = process.env[key];
    if (val && val.length >= 8) {
      sanitized = sanitized.split(val).join("[REDACTED]");
    }
  }

  sanitized = sanitized
    .replace(/Bearer\s+[A-Za-z0-9._\-+/=]+/gi, "Bearer [REDACTED]")
    .replace(/\bsb_secret_[A-Za-z0-9_\-]{8,}\b/g, "[REDACTED]")
    .replace(/\bsk-[A-Za-z0-9_\-]{12,}\b/g, "[REDACTED]")
    .replace(/\bre_[A-Za-z0-9_\-]{12,}\b/g, "[REDACTED]")
    .replace(/\bAIza[A-Za-z0-9_\-]{12,}\b/g, "[REDACTED]")
    .replace(/\bAQ\.[A-Za-z0-9._\-]{12,}\b/g, "[REDACTED]")
    .replace(/\beyJ[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+\b/g, "[REDACTED]");

  return sanitized;
}
