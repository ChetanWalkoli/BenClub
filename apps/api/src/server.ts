import http from 'node:http';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { env } from './config/env.js';
import { createServerApp } from './app.js';
import { CanvasDocument } from './models/canvas-document.model.js';
import { CanvasDocumentUpdate } from './models/canvas-document-update.model.js';
import { Comment } from './models/comment.model.js';
import { Invitation } from './models/invitation.model.js';
import { WorkspaceSnapshot } from './models/workspace-snapshot.model.js';
import { attachCollaborationServer } from './modules/collaboration/collaboration.server.js';
import type { CollaborationServerHandle } from './modules/collaboration/collaboration.types.js';
import { MongoRoomPersistence } from './modules/collaboration/persistence/mongo-room-persistence.js';
import { CanvasContextService } from './modules/ai/canvas-context.service.js';
import { SnapshotService } from './modules/snapshots/snapshot.service.js';
import { logger } from './utils/logger.js';

async function startServer(): Promise<void> {
  await connectDatabase(env.MONGODB_URI);
  await Promise.all([
    CanvasDocument.syncIndexes(),
    CanvasDocumentUpdate.syncIndexes(),
    Comment.syncIndexes(),
    Invitation.syncIndexes(),
    WorkspaceSnapshot.syncIndexes(),
  ]);

  const persistence = new MongoRoomPersistence();
  let collaborationRef: CollaborationServerHandle | null = null;
  const getActiveRoomDoc = (roomId: string) => collaborationRef?.getActiveRoomDoc(roomId) ?? null;

  const canvasContextService = new CanvasContextService({
    getActiveRoomDoc,
    persistence,
  });
  const snapshotService = new SnapshotService({
    getActiveRoomDoc,
    persistence,
  });

  const { app, sessionMiddleware } = createServerApp({
    canvasContextService,
    snapshotService,
    onMemberRemoved: (roomId, userId) => {
      collaborationRef?.disconnectUserFromRoom(roomId, userId);
    },
    getOperationalHealth: () => ({
      activeRooms: collaborationRef?.getActiveRoomCount() ?? 0,
      activeConnections: collaborationRef?.getTotalClientCount() ?? 0,
      persistence: persistence.getHealthSummary(),
    }),
  });
  const httpServer = http.createServer(app);

  const collaboration = attachCollaborationServer(httpServer, {
    sessionMiddleware,
    allowedOrigin: env.WEB_ORIGIN,
    persistence,
  });
  collaborationRef = collaboration;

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
