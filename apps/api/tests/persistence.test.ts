import http, { type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import WebSocket from 'ws';
import { WebsocketProvider } from 'y-websocket';
import * as Y from 'yjs';
import { createServerApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { CanvasDocument } from '../src/models/canvas-document.model.js';
import { CanvasDocumentUpdate } from '../src/models/canvas-document-update.model.js';
import { User } from '../src/models/user.model.js';
import { Workspace } from '../src/models/workspace.model.js';
import { WorkspaceMember } from '../src/models/workspace-member.model.js';
import { attachCollaborationServer } from '../src/modules/collaboration/collaboration.server.js';
import { MongoRoomPersistence } from '../src/modules/collaboration/persistence/mongo-room-persistence.js';
import type { PersistenceStatusEvent } from '../src/modules/collaboration/persistence/persistence.types.js';

const TEST_MONGO_URI = 'mongodb://127.0.0.1:27017/benclub_test_persist';
const ALLOWED_ORIGIN = 'http://localhost:5173';

function extractCookieHeader(setCookies: string[] | undefined): string {
  if (!setCookies) return '';
  return setCookies.map((c) => c.split(';')[0]).join('; ');
}

function createAuthWsPolyfill(cookieHeader: string) {
  return class AuthWs extends WebSocket {
    constructor(url: string | URL, protocols?: string | string[]) {
      super(url, protocols, {
        headers: {
          Cookie: cookieHeader,
          Origin: ALLOWED_ORIGIN,
        },
      });
    }
  } as unknown as typeof globalThis.WebSocket;
}

async function waitFor(predicate: () => boolean, timeoutMs = 5000, label = 'condition'): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (predicate()) return;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error(`Timed out waiting for ${label}`);
}

function addSampleSticky(doc: Y.Doc, id: string, text: string): Uint8Array {
  let captured: Uint8Array = new Uint8Array();
  const onUpdate = (u: Uint8Array) => {
    captured = u;
  };
  doc.on('update', onUpdate);
  doc.transact(() => {
    const nodes = doc.getMap<Y.Map<unknown>>('nodes');
    const note = new Y.Map<unknown>();
    note.set('id', id);
    note.set('type', 'sticky');
    note.set('x', 100);
    note.set('y', 120);
    note.set('content', new Y.Text(text));
    nodes.set(id, note);
  });
  doc.off('update', onUpdate);
  return captured;
}

describe('Benclub Day 4 — MongoDB Binary Yjs Persistence & Server Restart Recovery', () => {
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
    vi.restoreAllMocks();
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

  async function seedWorkspace(roomId = `ws_persist_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`) {
    const user = await User.create({
      name: 'Maya Owner',
      email: `maya_${Math.random().toString(36).slice(2)}@benclub.dev`,
      passwordHash: '$2a$12$C6UzMDM.H6dfI/f/IKcEeO7e9J8lN7i1k8M2pZ1hB1uE4xG8rP7K.',
    });
    const workspace = await Workspace.create({
      name: 'Durable Canvas',
      description: 'MongoDB persistence test',
      ownerId: user._id,
      collaborationRoomId: roomId,
    });
    await WorkspaceMember.create({
      workspaceId: workspace._id,
      userId: user._id,
      role: 'owner',
      joinedAt: new Date(),
    });
    return { user, workspace, roomId };
  }

  it('persists binary updates idempotently, reconstructs state from multiple updates, and handles empty rooms', async () => {
    const { roomId } = await seedWorkspace();
    const persistence = new MongoRoomPersistence({ compactionThreshold: 50 });

    // Empty room loads cleanly
    const doc1 = new Y.Doc();
    await persistence.loadDocument(roomId, doc1);
    expect(doc1.getMap('nodes').size).toBe(0);

    // Persist 3 incremental binary updates + duplicate replay of update 1
    const u1 = addSampleSticky(doc1, 'n1', 'First sticky');
    const u2 = addSampleSticky(doc1, 'n2', 'Second sticky');
    const u3 = addSampleSticky(doc1, 'n3', 'Third sticky');

    persistence.onDocumentUpdate(roomId, u1, doc1);
    persistence.onDocumentUpdate(roomId, u1, doc1); // exact duplicate -> idempotent
    persistence.onDocumentUpdate(roomId, u2, doc1);
    persistence.onDocumentUpdate(roomId, u3, doc1);

    await persistence.flushRoom(roomId);

    const storedUpdates = await CanvasDocumentUpdate.find({ roomId }).lean();
    expect(storedUpdates).toHaveLength(3);
    expect(Buffer.isBuffer(storedUpdates[0].updateData.buffer ?? storedUpdates[0].updateData)).toBe(true);

    // Reconstruct into a brand-new Y.Doc
    const doc2 = new Y.Doc();
    await persistence.loadDocument(roomId, doc2);
    expect(doc2.getMap('nodes').size).toBe(3);
    const n2 = doc2.getMap<Y.Map<unknown>>('nodes').get('n2')!;
    expect((n2.get('content') as Y.Text).toString()).toBe('Second sticky');

    doc1.destroy();
    doc2.destroy();
  });

  it('compacts snapshots safely, preserves update logs on compaction failure, and preserves concurrent updates', async () => {
    const { roomId } = await seedWorkspace();
    const persistence = new MongoRoomPersistence({
      compactionThreshold: 100,
      maxRetries: 0,
      baseRetryDelayMs: 5,
    });

    const doc = new Y.Doc();
    await persistence.loadDocument(roomId, doc);

    const u1 = addSampleSticky(doc, 'n1', 'Before compaction');
    const u2 = addSampleSticky(doc, 'n2', 'Second note');
    persistence.onDocumentUpdate(roomId, u1, doc);
    persistence.onDocumentUpdate(roomId, u2, doc);
    await persistence.flushRoom(roomId);

    // Simulate compaction failure: snapshot write throws -> update logs MUST remain intact!
    const failSpy = vi
      .spyOn(CanvasDocument, 'findOneAndUpdate')
      .mockRejectedValueOnce(new Error('Simulated snapshot write failure'));

    await expect(persistence.compactRoom(roomId)).rejects.toThrow('Simulated snapshot write failure');
    failSpy.mockRestore();

    expect(await CanvasDocumentUpdate.countDocuments({ roomId })).toBe(2);

    // Simulate a concurrent update arriving right before snapshot finishes persisting
    const uConcurrent = addSampleSticky(doc, 'n3', 'Arrived during compaction');
    const originalFindOneAndUpdate = CanvasDocument.findOneAndUpdate.bind(CanvasDocument);
    let injectedConcurrent = false;
    const raceSpy = vi
      .spyOn(CanvasDocument, 'findOneAndUpdate')
      .mockImplementation((async (...args: Parameters<typeof CanvasDocument.findOneAndUpdate>) => {
        if (!injectedConcurrent) {
          injectedConcurrent = true;
          const ws = await Workspace.findOne({ collaborationRoomId: roomId }).lean();
          await CanvasDocumentUpdate.create({
            workspaceId: ws!._id,
            roomId,
            updateId: 'concurrent_update_during_compaction',
            updateData: Buffer.from(uConcurrent),
            createdAt: new Date(),
          });
        }
        return originalFindOneAndUpdate(...args);
      }) as typeof CanvasDocument.findOneAndUpdate);

    const result = await persistence.compactRoom(roomId);
    raceSpy.mockRestore();

    expect(result.compacted).toBe(true);
    expect(result.snapshotVersion).toBe(1);
    expect(result.removedUpdateCount).toBe(2);

    // The concurrent update that arrived during compaction was NOT deleted!
    const remainingUpdates = await CanvasDocumentUpdate.find({ roomId }).lean();
    expect(remainingUpdates).toHaveLength(1);
    expect(remainingUpdates[0].updateId).toBe('concurrent_update_during_compaction');

    // Full recovery merges compacted snapshot (n1, n2) + preserved concurrent update (n3)
    const recovered = new Y.Doc();
    await persistence.loadDocument(roomId, recovered);
    expect(Array.from(recovered.getMap('nodes').keys()).sort()).toEqual(['n1', 'n2', 'n3']);

    doc.destroy();
    recovered.destroy();
  });

  it('retries transient MongoDB write failures and rejects oversized payloads safely', async () => {
    const { roomId } = await seedWorkspace();
    const events: PersistenceStatusEvent[] = [];
    const persistence = new MongoRoomPersistence({
      maxRetries: 2,
      baseRetryDelayMs: 10,
      maxUpdateBytes: 256,
      onStatusChange: (e) => events.push(e),
    });

    const doc = new Y.Doc();
    await persistence.loadDocument(roomId, doc);

    // Fail first write transiently, then succeed on retry
    const originalCreate = CanvasDocumentUpdate.create.bind(CanvasDocumentUpdate);
    let failedOnce = false;
    const createSpy = vi
      .spyOn(CanvasDocumentUpdate, 'create')
      .mockImplementation(((...args: unknown[]) => {
        if (!failedOnce) {
          failedOnce = true;
          return Promise.reject(new Error('Transient DB hiccup'));
        }
        return (originalCreate as (...a: unknown[]) => Promise<unknown>)(...args);
      }) as typeof CanvasDocumentUpdate.create);

    const u1 = addSampleSticky(doc, 'n_retry', 'Survives transient error');
    persistence.onDocumentUpdate(roomId, u1, doc);
    await persistence.flushRoom(roomId);
    createSpy.mockRestore();

    expect(await CanvasDocumentUpdate.countDocuments({ roomId })).toBe(1);
    expect(persistence.getRoomStatus(roomId).state).toBe('saved');

    // Oversized binary update (> 256 bytes) is rejected without writing to MongoDB
    const huge = new Uint8Array(512).fill(7);
    persistence.onDocumentUpdate(roomId, huge, doc);
    await persistence.flushRoom(roomId);

    expect(await CanvasDocumentUpdate.countDocuments({ roomId })).toBe(1);
    expect(persistence.getRoomStatus(roomId).state).toBe('error');
    expect(events.some((e) => e.state === 'error')).toBe(true);

    doc.destroy();
  });

  it('restores persisted canvas state across a full server restart and resumes 3-client sync', async () => {
    // --- Boot Server #1 ---
    const ctx1 = createServerApp({ mongoUri: TEST_MONGO_URI, useMemorySessionStore: true });
    const http1: HttpServer = http.createServer(ctx1.app);
    const persist1 = new MongoRoomPersistence({ compactionThreshold: 20 });
    const collab1 = attachCollaborationServer(http1, {
      sessionMiddleware: ctx1.sessionMiddleware,
      allowedOrigin: ALLOWED_ORIGIN,
      persistence: persist1,
      emptyRoomTtlMs: 200,
    });

    await new Promise<void>((resolve) => http1.listen(0, '127.0.0.1', () => resolve()));
    const port1 = (http1.address() as AddressInfo).port;
    const httpUrl1 = `http://127.0.0.1:${port1}`;
    const wsUrl1 = `ws://127.0.0.1:${port1}/collaboration`;

    async function registerOn(baseUrl: string, name: string, email: string) {
      const agent = request.agent(baseUrl);
      const csrf = (await agent.get('/api/auth/csrf')).body.data.csrfToken as string;
      const res = await agent
        .post('/api/auth/register')
        .set('X-CSRF-Token', csrf)
        .send({ name, email, password: 'Password123!', confirmPassword: 'Password123!' });
      expect(res.status).toBe(201);
      return {
        agent,
        user: res.body.data.user as { id: string },
        csrfToken: res.body.data.csrfToken as string,
        cookie: extractCookieHeader(res.headers['set-cookie'] as unknown as string[] | undefined),
      };
    }

    const alice = await registerOn(httpUrl1, 'Alice', 'alice.restart@benclub.dev');
    const bob = await registerOn(httpUrl1, 'Bob', 'bob.restart@benclub.dev');
    const cara = await registerOn(httpUrl1, 'Cara', 'cara.restart@benclub.dev');

    const wsRes = await alice.agent
      .post('/api/workspaces')
      .set('X-CSRF-Token', alice.csrfToken)
      .send({ name: 'Restart Recovery Board' });
    const workspaceId = wsRes.body.data.workspace.id as string;
    const roomId = wsRes.body.data.workspace.collaborationRoomId as string;

    await WorkspaceMember.create([
      { workspaceId, userId: bob.user.id, role: 'editor', joinedAt: new Date() },
      { workspaceId, userId: cara.user.id, role: 'editor', joinedAt: new Date() },
    ]);

    // Connect Alice on Server #1 and create canvas content
    const doc1 = new Y.Doc();
    const prov1 = new WebsocketProvider(wsUrl1, roomId, doc1, {
      WebSocketPolyfill: createAuthWsPolyfill(alice.cookie),
      disableBc: true,
    });

    await waitFor(() => prov1.synced, 5000, 'Alice synced on server 1');

    doc1.transact(() => {
      const nodes = doc1.getMap<Y.Map<unknown>>('nodes');
      const n1 = new Y.Map<unknown>();
      n1.set('id', 'node_durable_1');
      n1.set('type', 'sticky');
      n1.set('x', 150);
      n1.set('y', 180);
      n1.set('content', new Y.Text('Persisted before server restart'));
      nodes.set('node_durable_1', n1);

      const n2 = new Y.Map<unknown>();
      n2.set('id', 'node_durable_2');
      n2.set('type', 'diagram');
      n2.set('title', new Y.Text('MongoDB Store'));
      nodes.set('node_durable_2', n2);
    });

    await waitFor(() => persist1.getRoomStatus(roomId).state === 'saved', 5000, 'MongoDB saved');
    await persist1.flushRoom(roomId);

    // Destroy Client 1 and SHUT DOWN Server #1 completely
    prov1.destroy();
    doc1.destroy();
    await collab1.close();
    await new Promise<void>((resolve) => http1.close(() => resolve()));

    // Verify snapshot was compacted & saved durably in MongoDB on unload
    const savedSnapshot = await CanvasDocument.findOne({ roomId }).lean();
    expect(savedSnapshot).not.toBeNull();
    expect(savedSnapshot!.snapshotVersion).toBeGreaterThanOrEqual(1);

    // --- Boot Brand-New Server #2 against the SAME MongoDB ---
    const ctx2 = createServerApp({ mongoUri: TEST_MONGO_URI, useMemorySessionStore: true });
    const http2: HttpServer = http.createServer(ctx2.app);
    const persist2 = new MongoRoomPersistence();
    const collab2 = attachCollaborationServer(http2, {
      sessionMiddleware: ctx2.sessionMiddleware,
      allowedOrigin: ALLOWED_ORIGIN,
      persistence: persist2,
    });

    await new Promise<void>((resolve) => http2.listen(0, '127.0.0.1', () => resolve()));
    const port2 = (http2.address() as AddressInfo).port;
    const httpUrl2 = `http://127.0.0.1:${port2}`;
    const wsUrl2 = `ws://127.0.0.1:${port2}/collaboration`;

    async function loginOn(baseUrl: string, email: string) {
      const agent = request.agent(baseUrl);
      const csrf = (await agent.get('/api/auth/csrf')).body.data.csrfToken as string;
      const res = await agent
        .post('/api/auth/login')
        .set('X-CSRF-Token', csrf)
        .send({ email, password: 'Password123!' });
      expect(res.status).toBe(200);
      return extractCookieHeader(res.headers['set-cookie'] as unknown as string[] | undefined);
    }

    const cookieA2 = await loginOn(httpUrl2, 'alice.restart@benclub.dev');
    const cookieB2 = await loginOn(httpUrl2, 'bob.restart@benclub.dev');
    const cookieC2 = await loginOn(httpUrl2, 'cara.restart@benclub.dev');

    // Join with 3 fresh empty Y.Docs on Server #2
    const docA2 = new Y.Doc();
    const docB2 = new Y.Doc();
    const docC2 = new Y.Doc();
    const provA2 = new WebsocketProvider(wsUrl2, roomId, docA2, {
      WebSocketPolyfill: createAuthWsPolyfill(cookieA2),
      disableBc: true,
    });
    const provB2 = new WebsocketProvider(wsUrl2, roomId, docB2, {
      WebSocketPolyfill: createAuthWsPolyfill(cookieB2),
      disableBc: true,
    });
    const provC2 = new WebsocketProvider(wsUrl2, roomId, docC2, {
      WebSocketPolyfill: createAuthWsPolyfill(cookieC2),
      disableBc: true,
    });

    try {
      await waitFor(
        () => provA2.synced && provB2.synced && provC2.synced,
        5000,
        'all 3 clients synced on server 2'
      );

      // All 3 fresh clients received the pre-restart MongoDB nodes automatically
      for (const d of [docA2, docB2, docC2]) {
        const nodes = d.getMap<Y.Map<unknown>>('nodes');
        expect(nodes.has('node_durable_1')).toBe(true);
        expect(nodes.has('node_durable_2')).toBe(true);
        expect((nodes.get('node_durable_1')!.get('content') as Y.Text).toString()).toBe(
          'Persisted before server restart'
        );
      }

      // Live collaboration resumes seamlessly across all 3 clients after restart
      addSampleSticky(docB2, 'node_after_restart', 'Added after restart by Bob');
      await waitFor(
        () =>
          docA2.getMap('nodes').has('node_after_restart') &&
          docC2.getMap('nodes').has('node_after_restart'),
        4000,
        'post-restart edit synced to A and C'
      );
    } finally {
      provA2.destroy();
      provB2.destroy();
      provC2.destroy();
      docA2.destroy();
      docB2.destroy();
      docC2.destroy();
      await collab2.close();
      await new Promise<void>((resolve) => http2.close(() => resolve()));
    }
  });
});
