import http, { type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import WebSocket from 'ws';
import { WebsocketProvider } from 'y-websocket';
import * as Y from 'yjs';
import { createServerApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { User } from '../src/models/user.model.js';
import { Workspace } from '../src/models/workspace.model.js';
import { WorkspaceMember } from '../src/models/workspace-member.model.js';
import { attachCollaborationServer } from '../src/modules/collaboration/collaboration.server.js';
import type { CollaborationServerHandle } from '../src/modules/collaboration/collaboration.types.js';

const TEST_MONGO_URI = 'mongodb://127.0.0.1:27017/benclub_test_collab';
const ALLOWED_ORIGIN = 'http://localhost:5173';

function extractCookieHeader(setCookies: string[] | undefined): string {
  if (!setCookies) return '';
  return setCookies.map((c) => c.split(';')[0]).join('; ');
}

function createAuthenticatedWsPolyfill(cookieHeader: string, origin = ALLOWED_ORIGIN) {
  return class AuthenticatedNodeWebSocket extends WebSocket {
    constructor(url: string | URL, protocols?: string | string[]) {
      super(url, protocols, {
        headers: {
          ...(cookieHeader ? { Cookie: cookieHeader } : {}),
          ...(origin ? { Origin: origin } : {}),
        },
      });
    }
  } as unknown as typeof globalThis.WebSocket;
}

async function waitForCondition(
  predicate: () => boolean,
  timeoutMs = 5000,
  label = 'condition'
): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (predicate()) return;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error(`Timed out waiting for ${label}`);
}

function probeRawUpgradeStatus(
  wsUrl: string,
  headers: Record<string, string> = {}
): Promise<number> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl, { headers });
    let settled = false;

    ws.once('open', () => {
      if (settled) return;
      settled = true;
      ws.close();
      resolve(101);
    });

    ws.once('unexpected-response', (_req, res) => {
      if (settled) return;
      settled = true;
      resolve(res.statusCode ?? 0);
    });

    ws.once('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

describe('Benclub Day 3 — Real-Time Yjs Collaboration Server', () => {
  let httpServer: HttpServer;
  let collabHandle: CollaborationServerHandle;
  let baseHttpUrl: string;
  let baseWsUrl: string;

  beforeAll(async () => {
    await connectDatabase(TEST_MONGO_URI);
    await Promise.all([User.syncIndexes(), Workspace.syncIndexes(), WorkspaceMember.syncIndexes()]);

    const { app, sessionMiddleware } = createServerApp({
      mongoUri: TEST_MONGO_URI,
      useMemorySessionStore: true,
    });

    httpServer = http.createServer(app);
    collabHandle = attachCollaborationServer(httpServer, {
      sessionMiddleware,
      allowedOrigin: ALLOWED_ORIGIN,
      emptyRoomTtlMs: 500,
    });

    await new Promise<void>((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => resolve());
    });

    const address = httpServer.address() as AddressInfo;
    baseHttpUrl = `http://127.0.0.1:${address.port}`;
    baseWsUrl = `ws://127.0.0.1:${address.port}/collaboration`;
  });

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      Workspace.deleteMany({}),
      WorkspaceMember.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    await collabHandle.close();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    if (mongoose.connection.db) {
      await mongoose.connection.db.dropDatabase();
    }
    await disconnectDatabase();
  });

  async function registerUser(name: string, email: string) {
    const agent = request.agent(baseHttpUrl);
    const csrfRes = await agent.get('/api/auth/csrf');
    const csrfToken = csrfRes.body.data.csrfToken as string;

    const regRes = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrfToken)
      .send({
        name,
        email,
        password: 'Password123!',
        confirmPassword: 'Password123!',
      });

    expect(regRes.status).toBe(201);
    const cookieHeader = extractCookieHeader(
      regRes.headers['set-cookie'] as unknown as string[] | undefined
    );

    return {
      agent,
      user: regRes.body.data.user as { id: string; name: string; email: string },
      csrfToken: regRes.body.data.csrfToken as string,
      cookieHeader,
    };
  }

  async function createSharedWorkspaceWithThreeMembers() {
    const owner = await registerUser('Alice Owner', 'alice@benclub.dev');
    const editorB = await registerUser('Bob Editor', 'bob@benclub.dev');
    const editorC = await registerUser('Cara Editor', 'cara@benclub.dev');

    const wsRes = await owner.agent
      .post('/api/workspaces')
      .set('X-CSRF-Token', owner.csrfToken)
      .send({ name: 'Shared Sync Room', description: '3-client Yjs test' });
    expect(wsRes.status).toBe(201);

    const workspaceId = wsRes.body.data.workspace.id as string;
    const roomId = wsRes.body.data.workspace.collaborationRoomId as string;

    await WorkspaceMember.create([
      { workspaceId, userId: editorB.user.id, role: 'editor', joinedAt: new Date() },
      { workspaceId, userId: editorC.user.id, role: 'editor', joinedAt: new Date() },
    ]);

    return { owner, editorB, editorC, workspaceId, roomId };
  }

  function connectClient(roomId: string, cookieHeader: string) {
    const doc = new Y.Doc();
    const provider = new WebsocketProvider(baseWsUrl, roomId, doc, {
      WebSocketPolyfill: createAuthenticatedWsPolyfill(cookieHeader),
      disableBc: true,
      maxBackoffTime: 500,
    });
    return { doc, provider };
  }

  it('Scenario F: enforces authentication, membership, room validity, origin, and session expiry', async () => {
    const { owner, editorB, roomId } = await createSharedWorkspaceWithThreeMembers();
    const outsider = await registerUser('Dan Outsider', 'dan@benclub.dev');

    // Unauthenticated rejected (401)
    const unauthStatus = await probeRawUpgradeStatus(`${baseWsUrl}/${roomId}`, {
      Origin: ALLOWED_ORIGIN,
    });
    expect(unauthStatus).toBe(401);

    // Invalid room format rejected (400)
    const invalidRoomStatus = await probeRawUpgradeStatus(`${baseWsUrl}/not-valid`, {
      Cookie: owner.cookieHeader,
      Origin: ALLOWED_ORIGIN,
    });
    expect(invalidRoomStatus).toBe(400);

    // Non-existent room rejected without disclosure (403)
    const missingRoomStatus = await probeRawUpgradeStatus(
      `${baseWsUrl}/ws_00000000-0000-0000-0000-000000000000`,
      { Cookie: owner.cookieHeader, Origin: ALLOWED_ORIGIN }
    );
    expect(missingRoomStatus).toBe(403);

    // Non-member rejected (403)
    const nonMemberStatus = await probeRawUpgradeStatus(`${baseWsUrl}/${roomId}`, {
      Cookie: outsider.cookieHeader,
      Origin: ALLOWED_ORIGIN,
    });
    expect(nonMemberStatus).toBe(403);

    // Invalid WebSocket origin rejected (403)
    const badOriginStatus = await probeRawUpgradeStatus(`${baseWsUrl}/${roomId}`, {
      Cookie: owner.cookieHeader,
      Origin: 'https://evil.example.com',
    });
    expect(badOriginStatus).toBe(403);

    // Authorized owner accepted (101)
    const ownerStatus = await probeRawUpgradeStatus(`${baseWsUrl}/${roomId}`, {
      Cookie: owner.cookieHeader,
      Origin: ALLOWED_ORIGIN,
    });
    expect(ownerStatus).toBe(101);

    // Authorized editor accepted (101)
    const editorStatus = await probeRawUpgradeStatus(`${baseWsUrl}/${roomId}`, {
      Cookie: editorB.cookieHeader,
      Origin: ALLOWED_ORIGIN,
    });
    expect(editorStatus).toBe(101);

    // Logged-out / expired session rejected (401)
    await owner.agent.post('/api/auth/logout').set('X-CSRF-Token', owner.csrfToken);
    const expiredStatus = await probeRawUpgradeStatus(`${baseWsUrl}/${roomId}`, {
      Cookie: owner.cookieHeader,
      Origin: ALLOWED_ORIGIN,
    });
    expect(expiredStatus).toBe(401);
  });

  it('Scenarios A, B & C: synchronizes sticky notes, concurrent property edits, and concurrent Y.Text edits across 3 clients', async () => {
    const { owner, editorB, editorC, roomId } = await createSharedWorkspaceWithThreeMembers();

    const clientA = connectClient(roomId, owner.cookieHeader);
    const clientB = connectClient(roomId, editorB.cookieHeader);
    const clientC = connectClient(roomId, editorC.cookieHeader);

    try {
      await waitForCondition(
        () => clientA.provider.synced && clientB.provider.synced && clientC.provider.synced,
        5000,
        'all 3 clients synced'
      );

      // Scenario A: Client A creates a sticky note -> Client B receives it -> B updates it -> A receives update
      clientA.doc.transact(() => {
        const nodes = clientA.doc.getMap<Y.Map<unknown>>('nodes');
        const note = new Y.Map<unknown>();
        note.set('id', 'node_1');
        note.set('type', 'sticky');
        note.set('x', 100);
        note.set('y', 120);
        note.set('tone', 'butter');
        note.set('content', new Y.Text('Shared spec'));
        nodes.set('node_1', note);
      });

      await waitForCondition(
        () => clientB.doc.getMap('nodes').has('node_1') && clientC.doc.getMap('nodes').has('node_1'),
        3000,
        'node_1 replicated to B and C'
      );

      // Scenario B & C: Concurrent property updates AND concurrent Y.Text edits across 3 clients
      const noteA = clientA.doc.getMap<Y.Map<unknown>>('nodes').get('node_1')!;
      const noteB = clientB.doc.getMap<Y.Map<unknown>>('nodes').get('node_1')!;
      const noteC = clientC.doc.getMap<Y.Map<unknown>>('nodes').get('node_1')!;

      // A updates position & inserts prefix into Y.Text
      clientA.doc.transact(() => {
        noteA.set('x', 240);
        (noteA.get('content') as Y.Text).insert(0, '[P0] ');
      });

      // B updates tone & appends suffix into Y.Text
      clientB.doc.transact(() => {
        noteB.set('tone', 'sage');
        const textB = noteB.get('content') as Y.Text;
        textB.insert(textB.length, ' — approved');
      });

      // C updates y coordinate concurrently
      clientC.doc.transact(() => {
        noteC.set('y', 300);
      });

      await waitForCondition(() => {
        const textA = (noteA.get('content') as Y.Text).toString();
        const textB = (noteB.get('content') as Y.Text).toString();
        const textC = (noteC.get('content') as Y.Text).toString();
        return (
          textA === '[P0] Shared spec — approved' &&
          textA === textB &&
          textB === textC &&
          noteA.get('x') === 240 &&
          noteB.get('x') === 240 &&
          noteC.get('x') === 240 &&
          noteA.get('y') === 300 &&
          noteA.get('tone') === 'sage' &&
          noteC.get('tone') === 'sage'
        );
      }, 4000, 'all 3 clients converge on properties and Y.Text');
    } finally {
      clientA.provider.destroy();
      clientB.provider.destroy();
      clientC.provider.destroy();
      clientA.doc.destroy();
      clientB.doc.destroy();
      clientC.doc.destroy();
    }
  });

  it('Scenario D: preserves concurrent in-memory edits during disconnect and converges after reconnect', async () => {
    const { owner, editorB, editorC, roomId } = await createSharedWorkspaceWithThreeMembers();

    const clientA = connectClient(roomId, owner.cookieHeader);
    const clientB = connectClient(roomId, editorB.cookieHeader);
    const clientC = connectClient(roomId, editorC.cookieHeader);

    try {
      await waitForCondition(
        () => clientA.provider.synced && clientB.provider.synced && clientC.provider.synced,
        5000,
        'initial 3-client sync'
      );

      // Disconnect Client B while keeping its Y.Doc alive in memory
      clientB.provider.disconnect();
      await waitForCondition(() => !clientB.provider.wsconnected, 2000, 'client B disconnected');

      // Clients A and C continue creating objects online
      clientA.doc.transact(() => {
        const n = new Y.Map<unknown>();
        n.set('id', 'node_from_A');
        n.set('type', 'sticky');
        n.set('content', new Y.Text('Added by A while B offline'));
        clientA.doc.getMap('nodes').set('node_from_A', n);
      });

      clientC.doc.transact(() => {
        const n = new Y.Map<unknown>();
        n.set('id', 'node_from_C');
        n.set('type', 'diagram');
        n.set('title', new Y.Text('Added by C while B offline'));
        clientC.doc.getMap('nodes').set('node_from_C', n);
      });

      // Client B edits its in-memory Y.Doc offline
      clientB.doc.transact(() => {
        const n = new Y.Map<unknown>();
        n.set('id', 'node_from_B_offline');
        n.set('type', 'sticky');
        n.set('content', new Y.Text('Created offline by B'));
        clientB.doc.getMap('nodes').set('node_from_B_offline', n);
      });

      // Reconnect Client B
      clientB.provider.connect();

      await waitForCondition(() => {
        const keysA = Array.from(clientA.doc.getMap('nodes').keys()).sort();
        const keysB = Array.from(clientB.doc.getMap('nodes').keys()).sort();
        const keysC = Array.from(clientC.doc.getMap('nodes').keys()).sort();
        const expected = ['node_from_A', 'node_from_B_offline', 'node_from_C'];
        return (
          JSON.stringify(keysA) === JSON.stringify(expected) &&
          JSON.stringify(keysB) === JSON.stringify(expected) &&
          JSON.stringify(keysC) === JSON.stringify(expected)
        );
      }, 5000, 'all 3 clients converge after B reconnects');
    } finally {
      clientA.provider.destroy();
      clientB.provider.destroy();
      clientC.provider.destroy();
      clientA.doc.destroy();
      clientB.doc.destroy();
      clientC.doc.destroy();
    }
  });

  it('Scenarios E & G: broadcasts presence/cursors, blocks user spoofing, and cleans up on disconnect', async () => {
    const { owner, editorB, editorC, roomId } = await createSharedWorkspaceWithThreeMembers();

    const clientA = connectClient(roomId, owner.cookieHeader);
    const clientB = connectClient(roomId, editorB.cookieHeader);
    const clientC = connectClient(roomId, editorC.cookieHeader);

    try {
      await waitForCondition(
        () => clientA.provider.synced && clientB.provider.synced && clientC.provider.synced,
        5000,
        'awareness clients synced'
      );

      clientA.provider.awareness.setLocalState({
        cursor: { x: 120, y: 240 },
        selectedNodeIds: ['node_a'],
      });

      // Client B deliberately tries to spoof Owner's identity — server must overwrite it with Bob Editor
      clientB.provider.awareness.setLocalState({
        user: { id: owner.user.id, name: 'Spoofed Owner', role: 'owner', color: '#000000' },
        cursor: { x: 420, y: 280 },
        selectedNodeIds: ['node_123'],
      });

      clientC.provider.awareness.setLocalState({
        cursor: { x: 500, y: 150 },
        selectedNodeIds: [],
      });

      await waitForCondition(() => {
        const states = Array.from(clientA.provider.awareness.getStates().values()) as Array<{
          user?: { id: string; name: string; role: string };
          cursor?: { x: number; y: number } | null;
          selectedNodeIds?: string[];
        }>;
        const bob = states.find((s) => s.user?.id === editorB.user.id);
        const cara = states.find((s) => s.user?.id === editorC.user.id);
        return (
          bob?.user?.name === 'Bob Editor' &&
          bob?.user?.role === 'editor' &&
          bob?.cursor?.x === 420 &&
          bob?.selectedNodeIds?.includes('node_123') &&
          cara?.user?.name === 'Cara Editor'
        );
      }, 4000, 'server-verified awareness presence and anti-spoofing');

      expect(collabHandle.getRoomClientCount(roomId)).toBe(3);

      // Scenario G: Client C disconnects -> presence disappears and server decrements client count
      clientC.provider.destroy();
      clientC.doc.destroy();

      await waitForCondition(() => {
        const states = Array.from(clientA.provider.awareness.getStates().values()) as Array<{
          user?: { id: string };
        }>;
        const hasCara = states.some((s) => s.user?.id === editorC.user.id);
        return !hasCara && collabHandle.getRoomClientCount(roomId) === 2;
      }, 4000, 'client C presence cleanup on disconnect');
    } finally {
      clientA.provider.destroy();
      clientB.provider.destroy();
      clientA.doc.destroy();
      clientB.doc.destroy();
    }
  });
});
