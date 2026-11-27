import { Redis } from 'ioredis';
import { env } from './env.js';
import { logger } from './logger.js';

let redisClient: Redis | null = null;
let redisReady = false;
let redisConnectPromise: Promise<boolean> | null = null;

export async function connectRedis(): Promise<boolean> {
  if (env.nodeEnv === 'test' || !env.redisUrl) {
    return false;
  }
  if (redisClient && redisReady) return true;
  if (redisConnectPromise) return redisConnectPromise;

  redisConnectPromise = (async () => {
    try {
      redisClient = new Redis(env.redisUrl, {
        maxRetriesPerRequest: 2,
        connectTimeout: 3500,
        lazyConnect: true,
      });
      redisClient.on('ready', () => {
        redisReady = true;
      });
      redisClient.on('error', (err) => {
        redisReady = false;
        logger.warn({ err: err.message }, 'Redis connection warning');
      });
      await redisClient.connect();
      const pong = await redisClient.ping();
      redisReady = pong === 'PONG';
      logger.info({ redisReady }, 'Connected to Redis');
      return redisReady;
    } catch (err) {
      redisReady = false;
      logger.warn({ err: (err as Error).message }, 'Redis unavailable; continuing without Redis cache');
      return false;
    }
  })();

  try {
    return await redisConnectPromise;
  } finally {
    redisConnectPromise = null;
  }
}

export function getRedisClient(): Redis | null {
  return redisReady ? redisClient : null;
}

export function isRedisReady(): boolean {
  return redisReady;
}
