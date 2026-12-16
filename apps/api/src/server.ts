import http from 'node:http';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { env } from './config/env.js';
import { createServerApp } from './app.js';
import { CanvasDocument } from './models/canvas-document.model.js';
import { CanvasDocumentUpdate } from './models/canvas-document-update.model.js';
import { attachCollaborationServer } from './modules/collaboration/collaboration.server.js';
import { MongoRoomPersistence } from './modules/collaboration/persistence/mongo-room-persistence.js';
import { logger } from './utils/logger.js';

async function startServer(): Promise<void> {
  await connectDatabase(env.MONGODB_URI);
  await Promise.all([CanvasDocument.syncIndexes(), CanvasDocumentUpdate.syncIndexes()]);

  const { app, sessionMiddleware } = createServerApp();
  const httpServer = http.createServer(app);
  const persistence = new MongoRoomPersistence();

  const collaboration = attachCollaborationServer(httpServer, {
    sessionMiddleware,
    allowedOrigin: env.WEB_ORIGIN,
    persistence,
  });

  httpServer.listen(env.PORT, () => {
    logger.info('Benclub API & collaboration server listening', {
      port: env.PORT,
      environment: env.NODE_ENV,
      webOrigin: env.WEB_ORIGIN,
    });
  });

  const shutdown = async (signal: string) => {
    logger.info('Shutting down Benclub server', { signal });
    await collaboration.close();
    httpServer.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

startServer().catch((err) => {
  logger.error('Failed to start Benclub server', {
    error: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});
