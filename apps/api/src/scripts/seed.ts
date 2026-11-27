import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { ensureBaselineSeed } from '../services/seeder.js';
import { logger } from '../config/logger.js';

async function run() {
  await connectDatabase();
  const force = process.argv.includes('--reset');
  const res = await ensureBaselineSeed(force);
  logger.info(res, 'Seed script completed');
  await disconnectDatabase();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
