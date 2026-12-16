import { connectDatabase, disconnectDatabase } from './config/database.js';
import { env } from './config/env.js';
import { createApp } from './app.js';
import { logger } from './utils/logger.js';

async function startServer(): Promise<void> {
  await connectDatabase(env.MONGODB_URI);

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    logger.info('Benclub API listening', {
      port: env.PORT,
      environment: env.NODE_ENV,
      webOrigin: env.WEB_ORIGIN,
    });
  });

  const shutdown = async (signal: string) => {
    logger.info('Shutting down Benclub API', { signal });
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

startServer().catch((err) => {
  logger.error('Failed to start Benclub API', {
    error: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});
