# AMG Labs — Smart Health Reports: Environment Setup Guide

This guide documents every environment variable supported by **AMG Labs — Smart Health Reports**, distinguishing **Essential Initial Setup** (actively consumed by the current runtime) from **Optional Future Integrations** (reserved for upcoming live adapters).

> **Security Rule:** Never commit `.env.local` or any real API keys, tokens, or secrets to Git. Only `.env.example` (with empty placeholders) is tracked in version control. Never prefix server-only secrets with `NEXT_PUBLIC_`.

---

## 1. Local Development Setup

1. Copy the template file if `.env.local` does not already exist:
   ```bash
   cp .env.example .env.local
   ```
2. Generate 32-byte cryptographically secure secrets for `REPORT_LINK_SECRET` and `SESSION_SECRET`:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
   Run the command twice so each variable receives its own unique 64-character hex value.
3. Keep `DEMO_MODE=true` for local exploration without external API keys.
4. Start the development server:
   ```bash
   npm install
   npm run dev
   ```
5. Verify configuration status locally (secrets are never exposed in the response):
   - Read status: `GET http://localhost:3000/api/integrations/status`
   - Run live connectivity probe (for implemented providers such as OpenAI): `POST http://localhost:3000/api/integrations/status`

---

## 2. Essential Initial Setup (Actively Consumed)

These variables are actively read and validated by `src/lib/env.ts`, `src/lib/ai-engine.ts`, and server-side API routes.

### 01. Application Configuration

| Variable | Purpose | Requirement | Exposure | Default |
| --- | --- | --- | --- | --- |
| `NEXT_PUBLIC_APP_NAME` | Public display name of the application | Optional | Public | `"AMG Labs"` |
| `NEXT_PUBLIC_APP_URL` | Canonical base URL of the app (no trailing slash) | Required in Production | Public | `http://localhost:3000` |
| `DEMO_MODE` | Enables (`true`) or disables (`false`) isolated Demonstration Mode | Optional (defaults to `true`) | Server-only | `true` |

**Isolation Guarantee:** When `DEMO_MODE=true`, fixed demo OTPs (`482910`) and demo role switching are strictly blocked from accessing non-demo (`isDemoData: false`) patient records. When `DEMO_MODE=false` in production, demo records are rejected and production security checks are enforced.

### 03. AI Provider Configuration — OpenAI (Active)

| Variable | Purpose | Requirement | Exposure | Default |
| --- | --- | --- | --- | --- |
| `AI_PROVIDER` | Selects active AI provider (`openai`, `gemini`, or blank for Demo Mode) | Optional | Server-only | _(empty)_ |
| `OPENAI_API_KEY` | OpenAI API secret key (`sk-...`) for live structured report explanations | Optional (Required for live AI) | Server-only | _(empty)_ |
| `OPENAI_MODEL` | OpenAI chat model used for report explanations | Optional | Server-only | `gpt-4o-mini` |

- **Official Dashboard:** [OpenAI Platform — API Keys](https://platform.openai.com/api-keys)
- **Configuration:** Create a project-scoped API key, set `AI_PROVIDER=openai`, and paste the key into `OPENAI_API_KEY`.
- **Failure Behavior:** Once configured, live OpenAI failures return a clear, sanitized HTTP error (`502`/`503`) and **never** silently fall back to simulated demonstration responses.
- **Verification:** Send `POST /api/integrations/status` to verify live connectivity against OpenAI's `/v1/models` endpoint. Status will transition from `Configured but unverified` to `Connected and verified` (or `Connection failed`).

### 08. Security & Secure Report Access (Active Validation)

| Variable | Purpose | Requirement | Exposure | Default |
| --- | --- | --- | --- | --- |
| `REPORT_LINK_SECRET` | 32+ byte secret for signing expiring patient report links | Required in Production | Server-only | _(generate locally)_ |
| `SESSION_SECRET` | 32+ byte secret for signing authenticated staff/patient sessions | Required in Production | Server-only | _(generate locally)_ |
| `REPORT_LINK_EXPIRY_HOURS` | Hours before a secure report link expires (`1`–`720`) | Optional | Server-only | `24` |
| `OTP_EXPIRY_MINUTES` | Minutes before a patient OTP expires (`1`–`60`) | Optional | Server-only | `5` |
| `OTP_MAX_ATTEMPTS` | Maximum failed OTP attempts before lockout (`1`–`10`) | Optional | Server-only | `5` |

- **Verification:** `GET /api/integrations/status` confirms that both secrets meet the 32-character non-placeholder requirement without exposing their values.

---

## 3. Optional & Reserved Integrations (Future Phases)

The variables below are validated by `src/lib/env.ts` and tracked by `src/lib/integrations-status.ts`, but their live runtime SDK adapters are not yet wired in application code. They will report status **`Not implemented`** until their corresponding backend integration is built.

### 02. Supabase — Database, Authentication & Private Storage

> A full 15-table PostgreSQL schema with Row Level Security (RLS) policies is already prepared in `supabase/migrations/202612250001_amg_labs_schema.sql`.

| Variable | Purpose | Requirement | Exposure |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project REST/Auth URL (`https://<ref>.supabase.co`) | Required in Production (`DEMO_MODE=false`) | Public |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase public anonymous key (governed by RLS) | Required in Production (`DEMO_MODE=false`) | Public |
| `SUPABASE_SERVICE_ROLE_KEY` | Privileged server-only key bypassing RLS for admin/webhook jobs | Required in Production (`DEMO_MODE=false`) | Server-only |

- **Official Dashboard:** [Supabase Dashboard](https://supabase.com/dashboard) → Select Project → **Project Settings** → **API**
- **Configuration:** Apply the SQL migration in `supabase/migrations/202612250001_amg_labs_schema.sql` via the Supabase SQL Editor or CLI, then populate the three variables.
- **Verification:** Confirm URL and keys are valid via `GET /api/integrations/status` (will show `Not implemented` until `@supabase/supabase-js` client wiring is added).

### 03. AI Provider — Google Gemini (Reserved)

| Variable | Purpose | Requirement | Exposure |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | Google AI Studio / Gemini API key | Optional (Reserved) | Server-only |
| `GEMINI_MODEL` | Gemini model identifier (e.g. `gemini-2.0-flash`) | Optional (Reserved) | Server-only |

- **Official Dashboard:** [Google AI Studio — API Keys](https://aistudio.google.com/apikey)

### 04. OCR — Scanned Report Extraction (Reserved)

| Variable | Purpose | Requirement | Exposure |
| --- | --- | --- | --- |
| `OCR_PROVIDER` | OCR engine identifier (e.g. `google_vision`, `textract`, `azure`) | Optional (Reserved) | Server-only |
| `OCR_API_KEY` | API key for key-authenticated OCR providers | Optional (Reserved) | Server-only |
| `GOOGLE_CLOUD_PROJECT_ID` | Google Cloud Project ID for Cloud Vision OCR | Optional (Reserved) | Server-only |
| `GOOGLE_APPLICATION_CREDENTIALS` | Server filesystem path to Google Cloud service account JSON | Optional (Reserved) | Server-only |

- **Official Dashboard:** [Google Cloud Console — APIs & Credentials](https://console.cloud.google.com/apis/credentials)

### 05. WhatsApp Business Cloud API (Reserved)

| Variable | Purpose | Requirement | Exposure | Default |
| --- | --- | --- | --- | --- |
| `WHATSAPP_API_TOKEN` | Permanent System User Access Token | Optional (Reserved) | Server-only | _(empty)_ |
| `WHATSAPP_PHONE_NUMBER_ID` | Registered WhatsApp Business Phone Number ID | Optional (Reserved) | Server-only | _(empty)_ |
| `WHATSAPP_BUSINESS_ACCOUNT_ID` | WhatsApp Business Account (WABA) ID | Optional (Reserved) | Server-only | _(empty)_ |
| `WHATSAPP_VERIFY_TOKEN` | Custom webhook verification string | Optional (Reserved) | Server-only | _(empty)_ |
| `WHATSAPP_APP_SECRET` | Meta App Secret for HMAC webhook signature validation | Optional (Reserved) | Server-only | _(empty)_ |
| `WHATSAPP_TEMPLATE_NAME` | Meta-approved template name for privacy-safe report alerts | Optional (Reserved) | Server-only | _(empty)_ |
| `WHATSAPP_TEMPLATE_LANGUAGE` | BCP-47 template language code | Optional (Reserved) | Server-only | `en` |

- **Official Dashboard:** [Meta for Developers — App Dashboard](https://developers.facebook.com/apps) → **WhatsApp** → **API Setup**

### 06. SMS & Patient OTP Verification (Reserved)

| Variable | Purpose | Requirement | Exposure |
| --- | --- | --- | --- |
| `SMS_PROVIDER` | Active SMS/OTP provider selector (`twilio` or `msg91`) | Optional (Reserved) | Server-only |
| `TWILIO_ACCOUNT_SID` | Twilio Account SID (`AC...`) | Optional (Reserved) | Server-only |
| `TWILIO_AUTH_TOKEN` | Twilio Auth Token | Optional (Reserved) | Server-only |
| `TWILIO_PHONE_NUMBER` | Twilio sender number in E.164 format (e.g. `+14155550100`) | Optional (Reserved) | Server-only |
| `TWILIO_VERIFY_SERVICE_SID` | Twilio Verify Service SID (`VA...`) for managed OTPs | Optional (Reserved) | Server-only |
| `MSG91_AUTH_KEY` | MSG91 Auth Key (India DLT alternative) | Optional (Reserved) | Server-only |
| `MSG91_TEMPLATE_ID` | DLT-approved MSG91 OTP/Notification Template ID | Optional (Reserved) | Server-only |
| `MSG91_SENDER_ID` | Registered 6-character MSG91 Sender ID | Optional (Reserved) | Server-only |

- **Official Dashboards:**
  - Twilio: [Twilio Console](https://console.twilio.com/)
  - MSG91: [MSG91 Control Panel](https://control.msg91.com/)

### 07. Email Delivery — Resend (Reserved)

| Variable | Purpose | Requirement | Exposure |
| --- | --- | --- | --- |
| `RESEND_API_KEY` | Resend API key (`re_...`) | Optional (Reserved) | Server-only |
| `EMAIL_FROM` | Verified sender address (e.g. `"AMG Labs <reports@yourdomain.com>"`) | Optional (Reserved) | Server-only |
| `EMAIL_REPLY_TO` | Support reply-to email address | Optional (Reserved) | Server-only |

- **Official Dashboard:** [Resend Dashboard — API Keys](https://resend.com/api-keys)

---

## 4. Vercel Deployment Configuration

When deploying to Vercel:

1. Open your project in the [Vercel Dashboard](https://vercel.com/dashboard) → **Settings** → **Environment Variables**.
2. Add variables separately for **Preview** (`DEMO_MODE=true`) and **Production** (`DEMO_MODE=false` once live Supabase & security secrets are ready).
3. **Never** add `NEXT_PUBLIC_` to any API key, token, or signing secret (`OPENAI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `REPORT_LINK_SECRET`, `SESSION_SECRET`, etc.).
4. Generate fresh, unique `REPORT_LINK_SECRET` and `SESSION_SECRET` values for Production — do not reuse local development secrets.
5. After deploying, verify configuration health via `GET https://<your-domain>/api/integrations/status` (and `POST` to verify OpenAI connectivity).

---

## 5. Integration Status States

The `/api/integrations/status` endpoint distinguishes six explicit states:

| State | Meaning |
| --- | --- |
| `Not configured` | Required credentials are not set in the environment. |
| `Configured but unverified` | Credentials are present and pass format validation, but live connectivity has not yet been probed. |
| `Connected and verified` | Live connectivity probe succeeded against the provider API. |
| `Connection failed` | Credentials are invalid/partial or the live verification probe failed. |
| `Demonstration mode` | Running in isolated deterministic Demonstration Mode (`DEMO_MODE=true`). |
| `Not implemented` | Environment variables are reserved, but the live runtime adapter is not yet built. |
