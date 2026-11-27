import type { IncomingMessage, ServerResponse } from 'node:http';
import { env } from './config/env.js';
import { connectDatabase } from './config/db.js';
import { connectRedis } from './config/redis.js';
import { ensureBaselineSeed } from './services/seeder.js';
import { createApp } from './app.js';

const app = createApp();
let initPromise: Promise<void> | null = null;

function ensureInitialized(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      await connectDatabase();
      // Connect Redis in background so cold starts never block on Redis handshake
      void connectRedis();
      // Production Atlas DB is already seeded; avoid redundant seed queries on every cold start
      if (!env.isProd) {
        await ensureBaselineSeed(false);
      }
    })().catch((err) => {
      // Reset so next request can retry if cold-start DB connect failed transiently
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  await ensureInitialized();
  return app(req as any, res as any);
}
