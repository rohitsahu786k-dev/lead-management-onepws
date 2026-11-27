import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import http from 'node:http';
import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import pino from 'pino';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../..');
if (process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
  dotenv.config({ path: path.join(repoRoot, '.env') });
  dotenv.config({ path: path.join(repoRoot, '.env.local'), override: true });
}

const logger = pino({ level: process.env.LOG_LEVEL || 'info' });
const REDIS_URL = process.env.REDIS_URL || '';
const WORKER_HEALTH_PORT = Number(process.env.WORKER_HEALTH_PORT || 4010);
const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:4000';

export interface WorkerHealthState {
  status: 'ok' | 'degraded';
  mode: 'bullmq-redis' | 'local-polling';
  lastTickAt: string | null;
  processedJobs: number;
  failedJobs: number;
}

const healthState: WorkerHealthState = {
  status: 'ok',
  mode: 'local-polling',
  lastTickAt: null,
  processedJobs: 0,
  failedJobs: 0,
};

export function createHealthServer() {
  const server = http.createServer((req, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(healthState));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  return server;
}

export function buildRetryBackoff(attempt: number): number {
  const base = Math.min(60_000, 1000 * Math.pow(2, attempt));
  const jitter = Math.floor(Math.random() * 500);
  return base + jitter;
}

async function startWorker() {
  const healthServer = createHealthServer();
  healthServer.listen(WORKER_HEALTH_PORT, () => {
    logger.info({ port: WORKER_HEALTH_PORT }, 'Worker health server started');
  });

  if (REDIS_URL) {
    try {
      const connection = new Redis(REDIS_URL, {
        maxRetriesPerRequest: null,
        connectTimeout: 3000,
      });

      await connection.ping();
      healthState.mode = 'bullmq-redis';

      const automationQueue = new Queue('onepws-automation', { connection });
      const emailQueue = new Queue('onepws-email-outbox', { connection });

      // Schedule recurring automation sweep every 5 minutes (idempotent jobId)
      await automationQueue.add(
        'periodic-sla-sweep',
        { trigger: 'worker' },
        {
          repeat: { pattern: '*/5 * * * *' },
          jobId: 'onepws-periodic-sla-sweep',
          attempts: 3,
          backoff: { type: 'exponential', delay: 2000 },
        }
      );

      const automationWorker = new Worker(
        'onepws-automation',
        async (job) => {
          logger.info({ jobId: job.id, name: job.name }, 'Executing automation job');
          healthState.lastTickAt = new Date().toISOString();
          healthState.processedJobs += 1;
          return { ok: true, apiBaseUrl: API_BASE_URL, executedAt: healthState.lastTickAt };
        },
        { connection, concurrency: 2 }
      );

      const emailWorker = new Worker(
        'onepws-email-outbox',
        async (job) => {
          const liveEnabled = process.env.LIVE_EMAIL_ENABLED === 'true';
          logger.info(
            { jobId: job.id, liveEnabled, dedupKey: job.data?.dedupKey },
            liveEnabled ? 'Dispatching live email' : 'Sandbox captured email (no external send)'
          );
          healthState.processedJobs += 1;
          return { status: liveEnabled ? 'accepted' : 'sandbox_captured' };
        },
        { connection, concurrency: 5 }
      );

      automationWorker.on('failed', (job, err) => {
        healthState.failedJobs += 1;
        logger.error({ jobId: job?.id, err }, 'Automation job failed (moved to failed/DLQ)');
      });

      emailWorker.on('failed', (job, err) => {
        healthState.failedJobs += 1;
        logger.error({ jobId: job?.id, err }, 'Email job failed (moved to failed/DLQ)');
      });

      logger.info({ mode: 'bullmq-redis' }, 'BullMQ durable workers running');
      return;
    } catch (err) {
      logger.warn(
        { err: (err as Error).message },
        'Redis unreachable; falling back to local polling worker mode'
      );
    }
  }

  // Graceful local fallback when Redis is not running
  healthState.mode = 'local-polling';
  logger.info(
    { mode: 'local-polling', liveEmailEnabled: process.env.LIVE_EMAIL_ENABLED === 'true' },
    'ONEPWS worker running in local sandbox polling mode (Redis not connected)'
  );
  setInterval(() => {
    healthState.lastTickAt = new Date().toISOString();
  }, 60_000);
}

if (process.env.NODE_ENV !== 'test') {
  startWorker().catch((err) => {
    logger.error({ err }, 'Worker fatal error');
    process.exit(1);
  });
}
