# ONEPWS Lead Intelligence — Feature Parity Matrix

This matrix maps every route, interaction, form, chart, master list, and workflow from the reference `index.html` prototype to the production MERN monorepo implementation, plus production additions required by the specification.

## 1. Routes & Modules

| # | Route | Prototype View | Production Features | Backend API(s) | Permissions | Automated Tests | Status |
|---|---|---|---|---|---|---|---|
| 1 | `/overview` (default) | `dashboard` | KPI cards (click-to-drill-down), monthly/weekly stacked product trends (Recharts), BU donut, top sources, Domestic/Export mix, assignment health, recent leads, owner performance, SLA summary, saved views, shareable URL filters, chart/table toggle, date ranges, role-safe CSV/XLSX export, print | `GET /api/v1/reports/overview`, `GET /api/v1/saved-views`, `GET /api/v1/reports/export` | All authenticated roles (Sales scoped to own leads) | Unit + Integration + E2E | Planned |
| 2 | `/enquiries` | `leads` | Full lead register with server-side search, filters (BU, product, source, group, region, owner, status, month, date range), sorting, pagination, bulk selection & assign, CSV/XLSX import (dry-run + commit), formula-safe CSV/XLSX export, create/edit modal (all 26 original + extended fields), detail drawer (6 tabs) | `GET/POST /api/v1/leads`, `GET/PATCH/DELETE /api/v1/leads/:id`, `POST /api/v1/leads/:id/notes`, `POST /api/v1/leads/:id/attachments`, `POST /api/v1/imports/leads/dry-run`, `POST /api/v1/imports/leads/commit` | Admin, Marketing (create/edit marketing fields), Coordinator (assign), Sales (own leads + sales fields), Management (read-only) | Unit + Integration + RBAC/IDOR + E2E | Planned |
| 3 | `/assignment-queue` | `assign` | Unassigned enquiries queue, KPI cards (Waiting, Forwarded, Rejected, Routing Rules), auto-route pending, rule simulation, manual single/bulk assignment & reassignment with open task transfer, handoff accept/reject, recently forwarded table | `GET /api/v1/assignments/queue`, `POST /api/v1/assignments/assign`, `POST /api/v1/assignments/auto-route`, `POST /api/v1/assignments/simulate` | Admin, Coordinator (view/assign); Marketing/Management (read-only); Sales (own handoff accept/reject) | Integration + SLA + E2E | Planned |
| 4 | `/pipeline` | `pipeline` | 7-lane Kanban board (`Unassigned`, `Assigned`, `Contacted / qualified`, `Proposal`, `Negotiation`, `Closed Won`, `Closed Lost / rejected`) with `@dnd-kit/core` drag-and-drop AND accessible stage transition dialog, mandatory close/loss validation, KPI cards, lane modal | `GET /api/v1/leads`, `PATCH /api/v1/leads/:id/stage` | Admin, Coordinator, Sales (own leads); Marketing/Management (read-only) | Integration + E2E | Planned |
| 5 | `/follow-ups` | `tasks` | Open/Overdue/Completed/All tabs, KPI cards, create follow-up task, complete task, run reminder check, calendar/list view toggle | `GET/POST /api/v1/tasks`, `PATCH /api/v1/tasks/:id/complete`, `POST /api/v1/automation/reminders` | Admin, Coordinator, Marketing, Sales (own leads); Management (read-only) | Integration + E2E | Planned |
| 6 | `/reports` | `reports` | Live weekly (Mon–Sun, FY Apr–Mar) & monthly product trends, Source × Product heatmaps (monthly & weekly), BU × Domestic/Export matrix, Sales-user performance (raw potential vs unique-SAP opportunity revenue), SLA median/p90 & breach counts, funnel, rejection/loss reasons, period comparison, CSV/XLSX exports, Report Scheduling subpage | `GET /api/v1/reports/analytics`, `GET /api/v1/reports/export`, `GET/POST/PATCH/DELETE /api/v1/report-schedules` | All authenticated roles (Sales scoped to own leads; Management full read-only) | Unit + Integration + E2E | Planned |
| 7 | `/notifications` | `inbox` | Email outbox & in-app notifications (read/unread), All/Queued/Processed tabs, email preview, compose simulated/sandbox email, delivery status tracking (`accepted`/`queued`/`sent`/`delivered`/`bounced`/`failed`/`unknown`), process outbox (sandbox) | `GET /api/v1/communications`, `POST /api/v1/communications/compose`, `POST /api/v1/communications/:id/process`, `GET/PATCH /api/v1/notifications` | All authenticated roles (scoped to accessible leads; digests Admin/Management only) | Integration + E2E | Planned |
| 8 | `/salesforce-sap` | `sync` | Legacy SF_Dump snapshot KPIs (207 rows, 10 won, 73 lost, 124 open, ₹86.46 L — strictly separate from marketing conversion), CSV upload & sample batch loader, unique SAP matching vs duplicate/unmatched review queue, apply safe unique matches, sync audit & watermark | `GET /api/v1/reconciliation/batches`, `POST /api/v1/reconciliation/import`, `POST /api/v1/reconciliation/sample`, `POST /api/v1/reconciliation/apply` | Admin (import/apply); Management/Coordinator (read-only) | Integration (unique vs duplicate SAP) + E2E | Planned |
| 9 | `/automation` | `automation` | 4-stage pipeline overview, KPI cards, workflow toggles (autoAssign, firstTask, stale, digest, SLA hours, stale days), webhook event simulator, run automation now, capture event log, execution history, digest preview, Integration Health subpage (queue backlog, last sync, signature failures, failed jobs, retry) | `GET/PATCH /api/v1/automation/config`, `POST /api/v1/automation/simulate-event`, `POST /api/v1/automation/run`, `GET /api/v1/automation/runs`, `GET /api/v1/automation/ingest-events`, `GET /api/v1/automation/digest-preview`, `GET /api/v1/integrations/health` | Admin only (digest preview Admin & Management) | Integration (webhook idempotency, SLA escalation once per tier) + E2E | Planned |
| 10 | `/data-quality` | `quality` | Contact details absent, Territory missing, Shared SAP IDs (dedup warning), Open assigned without stage update, duplicate review/merge queue | `GET /api/v1/reports/data-quality`, `POST /api/v1/leads/merge` | Admin, Coordinator, Marketing, Management (read-only), Sales (own) | Integration | Planned |
| 11 | `/accounts` | `accounts` | Normalized Account & Contact directory, repeat enquiry accounts (cross-sell), active accounts, drill-down modal/drawer of linked enquiries & opportunities | `GET /api/v1/accounts`, `GET /api/v1/accounts/:id` | All authenticated roles (Sales scoped) | Integration | Planned |
| 12 | `/team` | `users` | Team directory (38 legacy sales + 3 marketing + admins), create/edit/disable users, territory routing rules (ordered first-match, round-robin/weighted option, active/leave status), rule simulator | `GET/POST/PATCH /api/v1/users`, `GET/POST/PATCH/DELETE /api/v1/routing-rules` | Admin (full write); Coordinator (read + routing rules view); others read-only directory | Integration + RBAC | Planned |
| 13 | `/settings` | `settings` | Email automation toggles & SLA/sender/manager config, Source master (13 legacy + extensible), Product master (9 legacy + bucket mapping), Backup JSON export/restore (dev/demo), Lead CSV/XLSX template download, Demo reset (dev/demo only), Role access matrix | `GET/PATCH /api/v1/settings`, `GET/POST/PATCH /api/v1/masters/:type`, `GET /api/v1/admin/backup`, `POST /api/v1/admin/restore`, `POST /api/v1/admin/reset-demo` | Admin only (mutations); read-only reference for others | Integration + Backup/Restore | Planned |
| 14 | `/activity-log` | `audit` | Chronological audit log with actor, timestamp (IST), action, entity/lead ID, redacted before/after diff, request ID, search, CSV export | `GET /api/v1/audit`, `GET /api/v1/audit/export` | Admin, Management (all); Sales (own leads only) | Integration + RBAC | Planned |
| 15 | `/integrations/health` | Subpage (new) | Provider status (Website Elementor, Google Ads, Gmail, WhatsApp, Salesforce, SAP, Email SMTP/Mock), feature flags (`LIVE_EMAIL_ENABLED`, `LIVE_WHATSAPP_ENABLED`, `LIVE_INTEGRATIONS_ENABLED`), queue backlog, failed jobs + retry, signature failure count, secret rotation checklist (no raw secrets) | `GET /api/v1/integrations/health`, `POST /api/v1/integrations/jobs/:id/retry` | Admin only | Integration | Planned |
| 16 | `/reports/schedules` | Subpage (new) | Create/edit/pause recurring daily/weekly/monthly IST manager digest & report schedules, run history, deduplication per schedule+period+recipient | `GET/POST/PATCH/DELETE /api/v1/report-schedules` | Admin, Management (read) | Integration | Planned |

## 2. Preserved Legacy Data Model (26 Entry Sheet Fields + 10 SF_Dump Fields)

All 26 Entry Sheet fields are stored with canonical names and mapped 1:1 on CSV/XLSX import & export:
1. `Walking Miracle` -> `leadCode` (`L-0001`..`L-0524`+)
2. `Enquiry Received Date` -> `receivedDate` (UTC Date, displayed IST `YYYY-MM-DD`)
3. `Month & Year` -> derived `monthYear` (`Apr 2026` etc.)
4. `Enquiry Group` -> `enquiryGroup` (`Domestic` | `Export`)
5. `Company` -> `businessUnit` (`ONEPWS` | `PWS Floor` | `WMSPL`)
6. `Enquiry Source` -> `source` (13 canonical sources + configurable)
7. `Entered By (Marketing Team)` -> `enteredByName` + `enteredById`
8. `Assign To Sales_User (Name)` -> `ownerName` + `ownerId`
9. `Product` -> `product` (9 legacy labels + `productBucket`)
10. `Company Name` -> `companyName` + `accountId`
11. `Contact Person Name` -> `contactName` + `contactId`
12. `Designation` -> `designation`
13. `Email Address` -> `email`
14. `Contact No.` -> `phone`
15. `Enquiry Title/Subject` -> `subject`
16. `Enquiry Description` -> `description`
17. `Forwarding Status To Sales Person` -> `forwardingStatus` (`Pending` | `Done` | `Rejected`)
18. `Lead Rejected/Lost Remark` -> `rejectionRemark`
19. `Lead Status` -> `leadStage`
20. `Project Closed Status` -> `closeStatus` (`null` | `Closed Won` | `Closed Lost`)
21. `SAP Enquiry No.` -> `sapEnquiryNo`
22. `Lead Potential Value (Excl. Tax)` -> `potentialValueMinor` (integer paise / Decimal128)
23. `Stage Change Date` -> `stageChangeDate`
24. `Final Order Value` -> `finalOrderValueMinor` (integer paise / Decimal128)
25. `Reason for loss` -> `lossReason`
26. `Lost Enquiry Remarks` -> `lostRemarks`

Plus extended production fields: `region`, `country`, `state`, `city`, `priority`, `nextFollowUpDate`, `eventId`, `utmSource`, `utmMedium`, `utmCampaign`, `utmTerm`, `utmContent`, `landingPage`, `clickId`, `consentStatus`, `assignedAt`, `firstContactAt`, `lastMeaningfulActivityAt`, `archivedAt`, `version`, `rawImportData`, `sourceBatchId`, `sourceRowNumber`.

## 3. Baseline Demo Dataset Verification (524 Rows)

Decoded directly from `index.html` seed string:
- Total enquiries: **524**
- Business units: **291 ONEPWS**, **153 PWS Floor**, **80 WMSPL**
- Forwarding status: **516 Done (Forwarded)**, **8 Rejected**, **0 Pending**
- Enquiry group: **365 Domestic**, **159 Export**
- SAP Enquiry numbers in demo seed: 11 mapped rows (including shared SAP `900097` across 6 leads: `L-0063`, `L-0140`, `L-0197`, `L-0198`, `L-0199`, `L-0200`)
- Legacy SF_Dump reference snapshot (strictly separate): **207 records** (10 Closed Won, 73 Closed Lost, 124 Open, 176 nonblank SAP numbers, ₹86,45,836.50 final order value).

## 4. Unresolved Requirements & Safe Defaults

| Area | Unresolved Detail | Safe Production Default |
|---|---|---|
| Google Workspace OIDC | Live OAuth Client ID/Secret not yet provisioned | Implemented full OIDC flow + explicit allowlist; enabled `ENABLE_LOCAL_AUTH=true` in local dev/demo with argon2-hashed demo users (strictly blocked in production unless explicitly enabled). |
| Email Delivery | Admin provided `marketing@onepws.com` SMTP credentials in chat | Never committed to repo. Default `EMAIL_PROVIDER=mock` and `LIVE_EMAIL_ENABLED=false` (sandbox captures payload & preview only). Nodemailer SMTP adapter is fully implemented and activates only when admin sets `.env` + `LIVE_EMAIL_ENABLED=true`. |
| Territory / Region Mapping | Original 524 rows had no region column | Preserved as `'Other / Unspecified'` (never guessed). Admin configures approved routing rules in Team & Regions. |
| Campaign Spend / ROI | No verified spend data in sheet | `CampaignCost` entity supported; CPL/ROI displays `Unavailable (no verified spend)` until admin enters verified spend. |
| MongoDB & Redis in Local Machine | Docker is not installed on this Windows workstation | Production `docker-compose.yml` includes MongoDB replica set (`rs0`) + Redis + Mailpit. Local dev/test automatically supports external `MONGODB_URI`/`REDIS_URL` OR `mongodb-memory-server` + in-process BullMQ/queue fallback when running locally without Docker. |
| Malware Scanning | ClamAV not installed locally | File uploads enforce size limits, `file-type` magic-byte MIME verification, filename sanitization, and pluggable scanner hook (logs `scanStatus: 'skipped-local'` in dev). |
