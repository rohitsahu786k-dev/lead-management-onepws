import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { connectDatabase } from './config/db.js';
import { connectRedis } from './config/redis.js';
import { ensureBaselineSeed } from './services/seeder.js';
import { createApp } from './app.js';

async function bootstrap() {
  await connectDatabase();
  const redisConnected = await connectRedis();
  const seeded = await ensureBaselineSeed(false);
  logger.info({ ...seeded, redisConnected }, 'Database & Redis initialized');

  const app = createApp();
  app.listen(env.port, () => {
    logger.info(
      {
        port: env.port,
        demoMode: env.demoMode,
        liveEmailEnabled: env.liveEmailEnabled,
        liveIntegrationsEnabled: env.liveIntegrationsEnabled,
      },
      `ONEPWS Lead Intelligence API listening on http://localhost:${env.port}`
    );
  });
}

bootstrap().catch((err) => {
  logger.error({ err }, 'Fatal startup error');
  process.exit(1);
});
