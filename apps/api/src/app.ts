import crypto from 'node:crypto';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import pinoHttp from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { isDatabaseReady } from './config/db.js';
import { isRedisReady } from './config/redis.js';
import { openApiSpec } from './config/openapi.js';
import { requireCsrf } from './middleware/auth.js';
import { authRouter } from './routes/auth.js';
import { leadsRouter } from './routes/leads.js';
import { assignmentsRouter } from './routes/assignments.js';
import { tasksRouter } from './routes/tasks.js';
import { reportsRouter } from './routes/reports.js';
import { communicationsRouter } from './routes/communications.js';
import { reconciliationRouter } from './routes/reconciliation.js';
import { automationRouter } from './routes/automation.js';
import { webhooksRouter } from './routes/webhooks.js';
import { adminRouter } from './routes/admin.js';
import { mediaRouter } from './routes/media.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  // Request ID
  app.use((req, res, next) => {
    const id = String(req.headers['x-request-id'] || crypto.randomUUID());
    req.requestId = id;
    res.setHeader('X-Request-Id', id);
    next();
  });

  if (env.nodeEnv !== 'test') {
    app.use((pinoHttp as unknown as (opts: { logger: typeof logger }) => express.RequestHandler)({ logger }));
  }

  app.use(
    helmet({
      contentSecurityPolicy: false, // Frontend serves its own CSP in reverse proxy
      crossOriginResourcePolicy: { policy: 'same-site' },
    })
  );

  app.use(
    cors((req, cb) => {
      const origin = req.headers.origin;
      const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
      const isSameHost =
        Boolean(origin && host) &&
        (origin === `https://${host}` || origin === `http://${host}`);
      const isAllowed =
        !origin ||
        isSameHost ||
        env.corsAllowedOrigins.includes(origin) ||
        /^https:\/\/([a-z0-9-]+\.)?onepws\.com$/i.test(origin) ||
        /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(origin);

      if (isAllowed) {
        cb(null, { origin: true, credentials: true });
      } else {
        cb(new Error('Origin not allowed by CORS'));
      }
    })
  );

  app.use(cookieParser());

  // Capture raw body for webhook HMAC verification
  app.use(
    express.json({
      limit: '5mb',
      verify: (req: any, _res, buf) => {
        req.rawBody = buf.toString('utf8');
      },
    })
  );
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));

  // Rate limiting on auth and webhooks
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: env.nodeEnv === 'test' ? 1000 : 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: { code: 'RATE_LIMITED', message: 'Too many authentication attempts' } },
  });

  const webhookLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
  });

  // Health & readiness probes
  app.get('/api/v1/health', (_req, res) => {
    res.json({ status: 'ok', service: 'onepws-api', timestamp: new Date().toISOString() });
  });

  app.get('/api/v1/ready', (_req, res) => {
    const dbReady = isDatabaseReady();
    res.status(dbReady ? 200 : 503).json({
      status: dbReady ? 'ready' : 'not_ready',
      database: dbReady ? 'connected' : 'disconnected',
      redis: isRedisReady() ? 'connected' : 'not_configured',
    });
  });

  // OpenAPI documentation
  app.use('/api/v1/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));
  app.get('/api/v1/openapi.json', (_req, res) => res.json(openApiSpec));

  // CSRF protection on all cookie-authenticated mutations
  app.use('/api/v1', requireCsrf);

  // API v1 routers
  app.use('/api/v1/auth/login', authLimiter);
  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/leads', leadsRouter);
  app.use('/api/v1/assignments', assignmentsRouter);
  app.use('/api/v1/tasks', tasksRouter);
  app.use('/api/v1/reports', reportsRouter);
  app.use('/api/v1/communications', communicationsRouter);
  app.use('/api/v1/reconciliation', reconciliationRouter);
  app.use('/api/v1/automation', automationRouter);
  app.use('/api/v1/webhooks', webhookLimiter, webhooksRouter);
  app.use('/api/v1/admin', adminRouter);
  app.use('/api/v1/media', mediaRouter);

  // Centralized error handler
  app.use((err: any, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    logger.error({ err, requestId: req.requestId }, 'Unhandled API error');
    const status = err.status || 500;
    res.status(status).json({
      error: {
        code: err.code || 'INTERNAL_ERROR',
        message: env.isProd && status >= 500 ? 'Internal server error' : err.message || 'Server error',
        requestId: req.requestId,
      },
    });
  });

  return app;
}
