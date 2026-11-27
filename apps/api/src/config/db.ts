import mongoose from 'mongoose';
import { env } from './env.js';
import { logger } from './logger.js';

let memoryServer: { stop: () => Promise<boolean>; getUri: () => string } | null = null;
let connectedUri = '';
let connectingPromise: Promise<string> | null = null;

export async function connectDatabase(customUri?: string): Promise<string> {
  if (mongoose.connection.readyState === 1) {
    return connectedUri;
  }
  if (connectingPromise) {
    return connectingPromise;
  }

  connectingPromise = (async () => {
    const targetUri = env.nodeEnv === 'test' ? '' : customUri || env.mongodbUri;

    if (targetUri) {
      try {
        await mongoose.connect(targetUri, {
          serverSelectionTimeoutMS: 10000,
          maxPoolSize: 10,
          minPoolSize: 0,
          socketTimeoutMS: 45000,
        });
        connectedUri = targetUri;
        logger.info({ mode: 'external-mongodb' }, 'Connected to MongoDB');
        return connectedUri;
      } catch (err) {
        if (env.isProd) {
          logger.error({ err }, 'Failed to connect to MongoDB in production');
          throw err;
        }
        logger.warn(
          { err: (err as Error).message },
          'External MongoDB unreachable in development; starting mongodb-memory-server fallback'
        );
      }
    } else if (env.isProd) {
      throw new Error('MONGODB_URI is required in production');
    }

    const { MongoMemoryServer } = await import('mongodb-memory-server');
    memoryServer = await MongoMemoryServer.create();
    connectedUri = memoryServer.getUri();
    await mongoose.connect(connectedUri);
    logger.info({ mode: 'mongodb-memory-server' }, 'Connected to in-memory MongoDB for local dev/test');
    return connectedUri;
  })();

  try {
    return await connectingPromise;
  } finally {
    connectingPromise = null;
  }
}

export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
}

export function isDatabaseReady(): boolean {
  return mongoose.connection.readyState === 1;
}
