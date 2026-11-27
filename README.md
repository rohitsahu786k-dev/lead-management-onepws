# ONEPWS Lead Intelligence — Production MERN CRM

Internal Lead Intelligence CRM for **ONEPWS**, **PWS Floor**, and **WMSPL**, built as a TypeScript MERN monorepo (`pnpm` workspaces) with full feature parity to the reference prototype plus production authentication, server-side RBAC/IDOR protection, durable automation, SAP/Salesforce reconciliation, and formula-safe CSV/XLSX import & export.

## Quick Start (Local Development)

### Prerequisites
- Node.js 20+ (tested on Node 24 LTS)
- `pnpm` 9+ (`pnpm@12.8.1`)
- Optional: MongoDB 7 replica set + Redis 7 (via `docker compose up`), OR run directly without Docker using the automatic local `mongodb-memory-server` + in-process worker fallback.

### Run Locally
```bash
pnpm install
pnpm --filter @onepws/shared build
pnpm dev
```

- **Web App**: `http://localhost:5173`
- **API**: `http://localhost:4000/api/v1`
- **OpenAPI / Swagger UI**: `http://localhost:4000/api/v1/docs`

### Local Demo Accounts (`DEMO_MODE=true`, disabled in production)
Click any role card on the Login screen (password: `Onepws@Demo2026`):
- **Admin**: `admin@onepws.com`
- **Marketing**: `marketing@onepws.com`
- **Coordinator**: `coordinator@onepws.com`
- **Sales**: `anil.prajapat@onepws.com` / `yashwant.choubisa@onepws.com`
- **Management**: `management@onepws.com`

## Monorepo Architecture

- `packages/shared`: Zod schemas, constants (26 legacy fields, 10 SF fields, 13 sources, 9 products, 38 legacy owners), 524-row anonymized demo seed decoder, formula-injection-safe CSV/XLSX sanitizer, readiness scoring, IST week/FY helpers.
- `packages/ui`: Shared ONEPWS design tokens (`#E3262B`, `#981C23`, `#747477`, `#E9E5E5`) and utilities.
- `apps/api`: Express + TypeScript + Mongoose + Zod + `jose` HttpOnly JWT sessions + CSRF double-submit + `argon2` + `helmet` + `pino` + `multer` + `file-type` + `exceljs` + `nodemailer` + AWS S3 adapter + Swagger OpenAPI.
- `apps/worker`: BullMQ + `ioredis` durable background worker with exponential backoff + jitter and `/health` probe.
- `apps/web`: React 19 + TypeScript + Vite + Tailwind CSS + `@fontsource/be-vietnam-pro` (local bundled) + Recharts + TanStack Query + `@dnd-kit/core` + Lucide icons + Sonner toasts.

## Commands

| Command | Purpose |
|---|---|
| `pnpm dev` | Run API (`:4000`) and Web (`:5173`) concurrently |
| `pnpm dev:all` | Run API, Worker (`:4010`), and Web concurrently |
| `pnpm build` | Build all packages and apps in dependency order |
| `pnpm typecheck` | TypeScript strict check across all workspaces |
| `pnpm test` | Run all Vitest unit, integration & security acceptance suites |
| `pnpm seed` | Seed baseline data (respects `DEMO_MODE`; never seeds demo users in production) |
| `docker compose up --build` | Run full stack with MongoDB `rs0`, Redis, Mailpit, API, Worker, Nginx Web |

## Feature Flags & Safety Defaults

All external integrations default to **OFF** until explicitly enabled by an administrator:
- `DEMO_MODE=true` (local dev only; automatically disabled when `NODE_ENV=production`)
- `LIVE_EMAIL_ENABLED=false` (sandbox captures payload & preview locally)
- `LIVE_WHATSAPP_ENABLED=false`
- `LIVE_INTEGRATIONS_ENABLED=false`

## Documentation

- [Feature Parity Matrix](docs/FEATURE_PARITY_MATRIX.md)
- [Architecture & Package Rationale](docs/ARCHITECTURE.md)
- [Role & Permission Matrix](docs/ROLE_MATRIX.md)
- [Integration Setup Guides](docs/INTEGRATION_SETUP.md)
