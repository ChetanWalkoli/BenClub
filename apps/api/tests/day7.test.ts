import http, { type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import * as Y from 'yjs';
import { createServerApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { CanvasDocument } from '../src/models/canvas-document.model.js';
import { CanvasDocumentUpdate } from '../src/models/canvas-document-update.model.js';
import { User } from '../src/models/user.model.js';
import { Workspace } from '../src/models/workspace.model.js';
import { WorkspaceMember } from '../src/models/workspace-member.model.js';
import { attachCollaborationServer } from '../src/modules/collaboration/collaboration.server.js';
import { toUint8Array } from '../src/modules/collaboration/persistence/document-compactor.js';
import { MongoRoomPersistence } from '../src/modules/collaboration/persistence/mongo-room-persistence.js';

const TEST_MONGO_URI = 'mongodb://127.0.0.1:27017/benclub_test_day7';

describe('Benclub Day 7 — Observability, Security Headers & 1,000-Object Persistence Stress', () => {
  beforeAll(async () => {
    await connectDatabase(TEST_MONGO_URI);
    await Promise.all([
      User.syncIndexes(),
      Workspace.syncIndexes(),
      WorkspaceMember.syncIndexes(),
      CanvasDocument.syncIndexes(),
      CanvasDocumentUpdate.syncIndexes(),
    ]);
  });

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      Workspace.deleteMany({}),
      WorkspaceMember.deleteMany({}),
      CanvasDocument.deleteMany({}),
      CanvasDocumentUpdate.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    if (mongoose.connection.db) {
      await mongoose.connection.db.dropDatabase();
    }
    await disconnectDatabase();
  });

  it('exposes safe /api/health and /api/ready endpoints, request correlation IDs, and strict security headers', async () => {
    const { app } = createServerApp({
      useMemorySessionStore: true,
      getOperationalHealth: () => ({
        activeRooms: 2,
        activeConnections: 5,
        persistence: {
          trackedRooms: 2,
          pendingWrites: 0,
          bufferedUpdates: 0,
          errorRooms: 0,
        },
      }),
    });

    const healthRes = await request(app).get('/api/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.headers['x-request-id']).toBeTruthy();
    expect(healthRes.headers['referrer-policy']).toBe('no-referrer');
    expect(healthRes.headers['content-security-policy']).toContain("default-src 'self'");
    expect(healthRes.body.data.status).toBe('ok');
    expect(healthRes.body.data).not.toHaveProperty('mongoUri');

    const readyRes = await request(app).get('/api/ready');
    expect(readyRes.status).toBe(200);
    expect(readyRes.body.data.status).toBe('ready');
    expect(readyRes.body.data.collaboration).toEqual({
      activeRooms: 2,
      activeConnections: 5,
    });
    expect(readyRes.body.data.persistence.errorRooms).toBe(0);
  });

  it('persists, compacts, and recovers 1,000 canvas objects cleanly across graceful shutdown', async () => {
    const user = await User.create({
      name: 'Stress Owner',
      email: 'stress.owner@benclub.dev',
      passwordHash: '$2a$12$C6UzMDM.H6dfI/f/IKcEeO7e9J8lN7i1k8M2pZ1hB1uE4xG8rP7K.',
    });
    const roomId = `ws_stress_1000_${Date.now()}`;
    const workspace = await Workspace.create({
      name: '1000 Node Stress Board',
      description: 'Day 7 backend persistence benchmark',
      ownerId: user._id,
      collaborationRoomId: roomId,
    });
    await WorkspaceMember.create({
      workspaceId: workspace._id,
      userId: user._id,
      role: 'owner',
      joinedAt: new Date(),
    });

    const persistence = new MongoRoomPersistence({ compactionThreshold: 5 });
    const doc = new Y.Doc();
    const updates: Uint8Array[] = [];
    doc.on('update', (u) => {
      updates.push(new Uint8Array(u));
    });

    // Build 1,000 canvas objects across 10 incremental Yjs batches (100 objects/batch)
    for (let batch = 0; batch < 10; batch += 1) {
      doc.transact(() => {
        const nodesMap = doc.getMap<Y.Map<unknown>>('nodes');
        for (let i = 0; i < 100; i += 1) {
          const idx = batch * 100 + i;
          const id = `stress_n_${idx}`;
          const node = new Y.Map<unknown>();
          node.set('id', id);
          node.set('type', idx % 2 === 0 ? 'sticky' : 'diagram');
          node.set('x', (idx % 40) * 260);
          node.set('y', Math.floor(idx / 40) * 180);
          node.set('width', 220);
          node.set('height', 140);
          if (idx % 2 === 0) {
            node.set('content', new Y.Text(`Stress note ${idx}`));
            node.set('tone', 'butter');
          } else {
            node.set('title', new Y.Text(`Node ${idx}`));
            node.set('description', new Y.Text('Benchmark node'));
          }
          nodesMap.set(id, node);
        }
      });
    }

    for (const u of updates) {
      persistence.onDocumentUpdate(roomId, u, doc);
    }

    const { app, sessionMiddleware } = createServerApp({ useMemorySessionStore: true });
    const httpServer: HttpServer = http.createServer(app);
    const collaboration = attachCollaborationServer(httpServer, {
      sessionMiddleware,
      allowedOrigin: 'http://localhost:5173',
      persistence,
    });
    await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    const port = (httpServer.address() as AddressInfo).port;
    expect(port).toBeGreaterThan(0);

    // Graceful unload + shutdown flushes pending writes and compacts
    await persistence.unloadDocument(roomId, doc);
    doc.destroy();
    await collaboration.close();
    await new Promise<void>((r) => httpServer.close(() => r()));

    // Verify full 1,000-node recovery into a fresh Y.Doc after restart
    const recoveryPersistence = new MongoRoomPersistence();
    const recoveredDoc = new Y.Doc();
    await recoveryPersistence.loadDocument(roomId, recoveredDoc);

    expect(recoveredDoc.getMap('nodes').size).toBe(1000);
    const snapRecord = await CanvasDocument.findOne({ roomId }).lean();
    expect(snapRecord).toBeTruthy();
    expect(toUint8Array(snapRecord!.snapshotState).byteLength).toBeGreaterThan(1000);
    recoveredDoc.destroy();
  });
});
