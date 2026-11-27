import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../../..');
const isTestRuntime = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);

if (!isTestRuntime) {
  dotenv.config({ path: path.join(repoRoot, '.env') });
  dotenv.config({ path: path.join(repoRoot, '.env.local'), override: true });
}

export const env = {
  nodeEnv: isTestRuntime ? 'test' : process.env.NODE_ENV || 'development',
  isProd: !isTestRuntime && process.env.NODE_ENV === 'production',
  port: Number(process.env.PORT || 4000),
  appBaseUrl: process.env.APP_BASE_URL || 'http://localhost:5173',
  apiBaseUrl: process.env.API_BASE_URL || 'http://localhost:4000',
  corsAllowedOrigins: Array.from(
    new Set(
      [
        ...(process.env.CORS_ALLOWED_ORIGINS || 'http://localhost:5173')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '',
        process.env.VERCEL_PROJECT_PRODUCTION_URL
          ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
          : '',
      ].filter(Boolean)
    )
  ),
  tz: process.env.TZ || 'Asia/Kolkata',
  logLevel: process.env.LOG_LEVEL || 'info',
  demoMode: process.env.DEMO_MODE !== 'false' && process.env.NODE_ENV !== 'production',
  liveEmailEnabled: process.env.LIVE_EMAIL_ENABLED === 'true',
  liveWhatsAppEnabled: process.env.LIVE_WHATSAPP_ENABLED === 'true',
  liveIntegrationsEnabled: process.env.LIVE_INTEGRATIONS_ENABLED === 'true',
  mongodbUri: process.env.MONGODB_URI || '',
  redisUrl: process.env.REDIS_URL || '',
  sessionSecret:
    process.env.SESSION_SECRET && process.env.SESSION_SECRET !== 'REPLACE_WITH_RANDOM_SECRET'
      ? process.env.SESSION_SECRET
      : 'dev-only-onepws-session-secret-change-in-production-32bytes',
  authMode: process.env.AUTH_MODE || 'google',
  enableLocalAuth:
    process.env.ENABLE_LOCAL_AUTH === 'true' ||
    (process.env.NODE_ENV !== 'production' && process.env.ENABLE_LOCAL_AUTH !== 'false'),
  googleClientId: process.env.GOOGLE_OAUTH_CLIENT_ID || '',
  googleClientSecret: process.env.GOOGLE_OAUTH_CLIENT_SECRET || '',
  googleRedirectUri:
    process.env.GOOGLE_OAUTH_REDIRECT_URI || 'http://localhost:4000/api/v1/auth/google/callback',
  allowedEmailDomains: (process.env.ALLOWED_EMAIL_DOMAINS || 'onepws.com,pwsfloor.com,wmspl.co.in')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean),
  bootstrapAdminEmail: (process.env.BOOTSTRAP_ADMIN_EMAIL || 'admin@onepws.com').toLowerCase(),
  emailProvider: process.env.EMAIL_PROVIDER || 'mock',
  emailFrom: process.env.EMAIL_FROM || 'marketing@onepws.com',
  emailReplyTo: process.env.EMAIL_REPLY_TO || 'marketing@onepws.com',
  smtpHost: process.env.SMTP_HOST || '',
  smtpPort: Number(process.env.SMTP_PORT || 587),
  smtpSecure: process.env.SMTP_SECURE === 'true',
  smtpUser: process.env.SMTP_USER || '',
  smtpPass: process.env.SMTP_PASS || '',
  emailTestAllowlist: (process.env.EMAIL_TEST_ALLOWLIST || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean),
  emailWebhookSecret: process.env.EMAIL_WEBHOOK_SIGNING_SECRET || 'dev-email-webhook-secret',
  storageProvider: process.env.STORAGE_PROVIDER || 'local',
  cloudinaryUrl: process.env.CLOUDINARY_URL || '',
  s3Endpoint: process.env.S3_ENDPOINT || '',
  s3Region: process.env.S3_REGION || 'ap-south-1',
  s3Bucket: process.env.S3_BUCKET || '',
  s3AccessKeyId: process.env.S3_ACCESS_KEY_ID || '',
  s3SecretAccessKey: process.env.S3_SECRET_ACCESS_KEY || '',
  s3ForcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true',
  websiteSecrets: {
    onepws: process.env.WEBSITE_ONEPWS_WEBHOOK_SECRET || 'dev-onepws-webhook-secret',
    wmspl: process.env.WEBSITE_WMSPL_WEBHOOK_SECRET || 'dev-wmspl-webhook-secret',
    pwsfloor: process.env.WEBSITE_PWSFLOOR_WEBHOOK_SECRET || 'dev-pwsfloor-webhook-secret',
  } as Record<string, string>,
  googleAdsWebhookKey: process.env.GOOGLE_ADS_LEAD_WEBHOOK_KEY || 'dev-gads-key',
  metaAppSecret: process.env.META_APP_SECRET || 'dev-meta-secret',
  metaVerifyToken: process.env.META_WEBHOOK_VERIFY_TOKEN || 'dev-meta-verify',
  assignmentSlaHours: Number(process.env.ASSIGNMENT_SLA_HOURS || 24),
  firstResponseSlaHours: Number(process.env.FIRST_RESPONSE_SLA_HOURS || 24),
  staleLeadDays: Number(process.env.STALE_LEAD_DAYS || 7),
};
