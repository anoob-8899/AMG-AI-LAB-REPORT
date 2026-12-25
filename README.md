# AMG Labs — Smart Health Reports

**Beyond Results. Better Understanding.**

AMG Labs Smart Health Reports is a healthcare web application that complements conventional laboratory reporting systems by transforming PDF laboratory reports into understandable, staff-reviewed, patient-friendly digital health reports.

## Architecture & Interfaces

1. **Laboratory Staff Dashboard (`/`)** — Desktop-first clinical workspace faithfully modeled on the Medivista Health Suite reference design:
   - Overview Dashboard (Selected Patient Overview with miniature original PDF preview, Today's Report Queue, Review Alerts, Lab Results, Essential Metrics, 2×2 Quick Actions, and the Dark Teal bottom processing/delivery/tasks panel).
   - Patient Management (Search, Add/Edit patient, Report & Delivery history, Consent & Authorized Channels).
   - Report Upload & Extraction (Drag-and-drop PDF upload, SHA-256 duplicate detection, scanned OCR flagging, deterministic reference-range classification).
   - Side-by-Side Staff Review Workspace (Original lab values & verification on the left; editable AI-assisted explanations, reviewer sign-off, RBAC approval gate, and audit trail on the right).
   - Report Delivery (Expiring secure links, privacy-safe notification preview, WhatsApp/SMS/Email channel dispatch, revoke & resend).
   - Configurable Laboratory Settings.

2. **Mobile-First Patient Portal (`/portal`)** — Dedicated mobile-native experience (`360px–430px` primary target):
   - OTP Identity Verification Gate (Demo OTP: `482910`).
   - Strict Patient Isolation (patients can only view their own staff-approved reports).
   - Latest Report summary (no medical health score), Deep Teal *"Your Report, Simplified"* card, *"Understand Your Results"* interactive list, Individual Test Explanation sheets with accurate numeric reference-range visualizations, Report History, Methodology-matched Trends, Original & Explained PDF downloads, and bounded Patient AI Report Assistant.

## Local Setup

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open:
- Staff Dashboard: `http://localhost:3000`
- Mobile Patient Portal: `http://localhost:3000/portal`

## Database Setup (Supabase PostgreSQL)

Apply the migration in [supabase/migrations/202612250001_amg_labs_schema.sql](supabase/migrations/202612250001_amg_labs_schema.sql) to your Supabase project using the Supabase CLI or SQL Editor, then configure `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` in `.env.local`.

## Deployment (Vercel)

1. Push the repository to GitHub/GitLab.
2. Import into Vercel (Next.js App Router auto-detected).
3. Add environment variables from `.env.example` in Vercel Project Settings (never expose server-only AI or messaging keys with `NEXT_PUBLIC_`).

## Feature Status Matrix

| Capability | Current Status | Notes |
| --- | --- | --- |
| Staff Dashboard & Mobile Patient Portal UI | **Working** | Full interactive workflows & local state persistence |
| Deterministic Reference-Range Classification | **Working** | Numeric ranges, `<`/`>`, qualitative, and lab-critical preservation |
| Original & Explained PDF Generation | **Working** | Live server-side `pdf-lib` endpoint (`/api/reports/pdf`) |
| AI Explanation Engine | **Live-Ready / Demo Mode** | Uses `OPENAI_API_KEY` when set; otherwise clearly labelled Demonstration Mode |
| Patient AI Report Assistant | **Working (Demo Mode)** | Strictly bounded to patient's own approved report data |
| Report Delivery (WhatsApp / SMS / Email) | **Simulated** | Requires `WHATSAPP_API_TOKEN`, Twilio, or Resend keys in `.env.local` |
| Scanned PDF OCR | **Simulated** | Configure `OCR_PROVIDER` & `OCR_API_KEY` for live OCR |
| Supabase Postgres / Auth / Private Storage | **Schema Ready** | Full 15-table SQL migration + RLS policies included |

> **Important Notice:** All seeded patients and reports are completely fictional demonstration data. Do not claim regulatory compliance (such as HIPAA, DISHA, or ISO 15189) or production clinical readiness without independent security, legal, and clinical verification.
