# ONEPWS Lead Intelligence — Architecture & Technical Design

## 1. Monorepo Layout (pnpm Workspaces)

```text
onepws-lead-portal/
├── apps/
│   ├── web/            # React 19 + TypeScript + Vite + Tailwind + Recharts + TanStack
│   ├── api/            # Express + TypeScript + Mongoose + Zod + Swagger + Pino
│   └── worker/         # BullMQ + ioredis durable automation & outbox worker
├── packages/
│   ├── shared/         # Zod schemas, domain types, 524-row seed decoder, CSV sanitizer, scoring, date/FY utils
│   └── ui/             # Shared ONEPWS design tokens, brand logo asset, accessible UI primitives
├── docs/               # Feature parity matrix, architecture, role matrix, integration & deployment guides
├── .github/workflows/  # CI pipeline (lint, typecheck, unit, integration, build)
├── docker-compose.yml  # Local/staging stack (MongoDB rs0, Redis, Mailpit, API, Worker, Web/Nginx)
├── .env.example        # Documented environment variables (no real secrets)
└── pnpm-workspace.yaml
```

## 2. Selected Libraries (One Per Responsibility)

### Frontend (`apps/web`)
- **Framework**: `react` 19, `react-dom` 19, `vite` 6, `typescript` 5.8
- **Routing**: `react-router-dom` 7
- **Styling & UI**: `tailwindcss` 3.4, `lucide-react`, `@radix-ui/react-dialog`, `@radix-ui/react-tabs`, `@radix-ui/react-dropdown-menu`, `class-variance-authority`, `clsx`, `tailwind-merge`
- **Typography**: `@fontsource/be-vietnam-pro` (local bundled weights 400, 500, 600, 700, 800 — zero external CDN dependency)
- **Server State & Tables**: `@tanstack/react-query` 5, `@tanstack/react-table` 8
- **Forms & Validation**: `react-hook-form` 7, `@hookform/resolvers`, `zod` 3
- **Charts**: `recharts` 2 (single charting library)
- **Drag & Drop**: `@dnd-kit/core`, `@dnd-kit/sortable`
- **Dates, Toasts, Command Palette**: `date-fns`, `date-fns-tz`, `sonner`, `cmdk`

### Backend (`apps/api` & `apps/worker`)
- **Runtime & HTTP**: Node.js 24 LTS, `express` 4, `typescript` 5.8
- **Database**: `mongoose` 8 (MongoDB 7 replica set; `mongodb-memory-server` for zero-dependency test/dev fallback)
- **Validation & OpenAPI**: `zod` 3, `swagger-ui-express`
- **Security**: `helmet`, `cors` (explicit allowlist), `cookie-parser`, `express-rate-limit`, `jose` (signed JWT sessions in HttpOnly SameSite cookies), `argon2` (local dev password hashing)
- **Logging**: `pino`, `pino-http` (with PII/secret redaction)
- **Files, CSV & Excel**: `multer`, `file-type`, `csv-parse`, `csv-stringify`, `exceljs`
- **Email & Storage**: `nodemailer` (SMTP adapter behind feature flag), `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner` (S3 adapter + local storage adapter)
- **Queue & Scheduling**: `bullmq`, `ioredis`

## 3. Security Architecture

1. **Authentication**:
   - Production default: Google Workspace OIDC SSO (`AUTH_MODE=google`) with explicit email allowlist (`User` table + `ALLOWED_EMAIL_DOMAINS`). Domain membership alone never grants access.
   - Local development/demo: optional `ENABLE_LOCAL_AUTH=true` with argon2id hashed passwords. Disabled in production.
   - Sessions stored in `HttpOnly`, `SameSite=Lax`, `Secure` (in prod) cookies using HS256/EdDSA JWT via `jose` with server-side session revocation (`Session` collection). Zero tokens in `localStorage`.
2. **CSRF Protection**:
   - Double-submit CSRF cookie (`onepws_csrf`) verified via `X-CSRF-Token` header on all state-changing cookie-authenticated requests (`POST`, `PUT`, `PATCH`, `DELETE`).
3. **Authorization (RBAC + Resource Scope)**:
   - Server-side middleware enforces role and resource-level ownership on every endpoint (leads, notes, attachments, reports, exports, audit logs, notifications).
   - `Sales` users can ONLY read/update leads where `ownerId === req.user.id` and ONLY edit sales/SAP fields (never marketing intake fields or other owners' records).
   - `Marketing` users can create leads and edit marketing fields, never sales closure/final order values.
   - `Coordinator` can assign/reassign leads within scope.
   - `Management` is strictly read-only across all endpoints.
   - `Admin` has full administrative access.
4. **Input & Export Safety**:
   - All inputs validated via Zod; HTML stripped/escaped; CSV/XLSX cells prefixed with `'` when starting with `=`, `+`, `-`, `@`, `\t`, `\r` (formula injection prevention).
   - Uploads verified by `file-type` magic bytes, bounded size (10 MB default), stored outside web root or private S3 bucket with short-lived presigned URLs.
   - Webhooks verified via HMAC-SHA256 signature + timestamp replay window + unique `eventId` compound index.

## 4. Data Integrity & Monetary Precision

- Monetary values (`potentialValueMinor`, `finalOrderValueMinor`) stored as integer minor units (paise = INR × 100) to avoid floating-point drift.
- Dates stored in UTC, formatted and bucketed in `Asia/Kolkata` (IST). Weekly buckets start Monday (`ISO week`), fiscal year Apr–Mar.
- `Opportunity` records are uniquely keyed by `(externalSystem, sapEnquiryNo)`. Multiple leads linked to the same SAP ID (via `LeadOpportunityLink`) NEVER double-count opportunity revenue.
- Legacy SF_Dump snapshot (207 rows) is explicitly separated from marketing lead register metrics.
- Missing historical values remain `null` (never coerced to `0` or `false`).

## 5. Durable Automation & Outbox Pattern

- Mutations that trigger side effects (acknowledgement, assignment notification, SLA escalation, digest) write to `OutboxJob` / `Communication` with a deterministic `dedupKey`.
- `apps/worker` consumes BullMQ queues (`email-outbox`, `automation-checks`, `report-digests`, `sf-sync`) with exponential backoff + jitter, dead-letter tracking, and admin retry.
- All live external senders are gated behind `LIVE_EMAIL_ENABLED`, `LIVE_WHATSAPP_ENABLED`, `LIVE_INTEGRATIONS_ENABLED` (all `false` by default). In sandbox mode, payloads are rendered and recorded in `Communication` with `status: 'sandbox_captured'` for preview without transmitting externally.
