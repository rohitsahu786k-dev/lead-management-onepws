# ONEPWS Lead Intelligence — Integration Setup Guides

> **Important Security Notice:** All live external integrations are **OFF by default** (`LIVE_EMAIL_ENABLED=false`, `LIVE_WHATSAPP_ENABLED=false`, `LIVE_INTEGRATIONS_ENABLED=false`). Never commit credentials, app passwords, or service account JSON files to git. Store secrets in your local gitignored `.env` or production secret manager.

## 1. Google Workspace SMTP / Email Delivery

When an administrator approves live email delivery:
1. In your gitignored `.env` (or secret manager), configure:
   ```env
   EMAIL_PROVIDER=smtp
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=587
   SMTP_SECURE=false
   SMTP_USER=marketing@onepws.com
   SMTP_PASS=<google-app-password-in-secret-manager>
   EMAIL_FROM=marketing@onepws.com
   EMAIL_REPLY_TO=marketing@onepws.com
   # Start with staging allowlist before opening live mode:
   EMAIL_TEST_ALLOWLIST=admin@onepws.com,marketing@onepws.com
   LIVE_EMAIL_ENABLED=true
   ```
2. Verify delivery in **Email & notifications** and **Integration health**.
3. Remove `EMAIL_TEST_ALLOWLIST` only after staging sign-off.

## 2. Google Workspace OIDC SSO (Production Auth)

1. In Google Cloud Console, create an OAuth 2.0 Web Application credential for your organization (`onepws.com`, `pwsfloor.com`, `wmspl.co.in`).
2. Add authorized redirect URI: `https://<your-domain>/api/v1/auth/google/callback`.
3. Set `AUTH_MODE=google`, `ENABLE_LOCAL_AUTH=false`, `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, and `BOOTSTRAP_ADMIN_EMAIL`.
4. Pre-approve employee accounts in **Team & regions** (domain membership alone does not grant access).

## 3. Website / Elementor Webhooks

- Endpoint: `POST /api/v1/webhooks/website/:siteKey` (`onepws`, `wmspl`, `pwsfloor`)
- Headers:
  - `X-ONEPWS-Timestamp`: Unix epoch seconds (5-minute replay protection window)
  - `X-ONEPWS-Signature`: `sha256=<HMAC-SHA256(secret, "${timestamp}.${rawBody}")>`
- Configure `WEBSITE_ONEPWS_WEBHOOK_SECRET`, `WEBSITE_WMSPL_WEBHOOK_SECRET`, `WEBSITE_PWSFLOOR_WEBHOOK_SECRET` in your server secret store (never in client JavaScript).

## 4. Google Sheets Read-Only Migration

- Target Sheet ID: `1LfAl6Xt_n6kFqXjTUo0H5xiXWMAQnuA2RyU-T2Q2Q0c`
- Share read-only with a dedicated Google Service Account and mount its key via `GOOGLE_APPLICATION_CREDENTIALS`, OR export CSV/XLSX and use **All enquiries → Import CSV/XLSX** (which runs a dry-run validation & duplicate check before committing and never sends historical acknowledgement emails).

## 5. Salesforce / SAP Read-Only Sync

- Use **Salesforce / SAP** CSV staging immediately, or configure read-only OAuth credentials (`SALESFORCE_CLIENT_ID`, `SALESFORCE_CLIENT_SECRET`, `SAP_BASE_URL`).
- Only unique SAP Enquiry Numbers are auto-applied; shared SAP IDs (e.g. `900097`) and unmatched rows remain in manual review.

## 6. Meta / WhatsApp Business & Google Ads

- WhatsApp verification endpoint: `GET /api/v1/webhooks/whatsapp` (uses `META_WEBHOOK_VERIFY_TOKEN`).
- Google Ads website attribution arrives automatically via UTM parameters (`utmSource`, `utmMedium`, `utmCampaign`, `landingPage`, `clickId`) on website webhooks without requiring Google Ads API access.
