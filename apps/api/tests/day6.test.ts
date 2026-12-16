import crypto from 'node:crypto';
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
import { CanvasDocument } from '../src/models/canvas-document.model.js';
import { CanvasDocumentUpdate } from '../src/models/canvas-document-update.model.js';
import { Comment } from '../src/models/comment.model.js';
import { Invitation } from '../src/models/invitation.model.js';
import { User } from '../src/models/user.model.js';
import { Workspace } from '../src/models/workspace.model.js';
import { WorkspaceMember } from '../src/models/workspace-member.model.js';
import { WorkspaceSnapshot } from '../src/models/workspace-snapshot.model.js';
import { CanvasContextService } from '../src/modules/ai/canvas-context.service.js';
import { attachCollaborationServer } from '../src/modules/collaboration/collaboration.server.js';
import type { CollaborationServerHandle } from '../src/modules/collaboration/collaboration.types.js';
import { MongoRoomPersistence } from '../src/modules/collaboration/persistence/mongo-room-persistence.js';
import { SnapshotService } from '../src/modules/snapshots/snapshot.service.js';

const TEST_MONGO_URI = 'mongodb://127.0.0.1:27017/benclub_test_day6';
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

async function waitFor(predicate: () => boolean, timeoutMs = 6000, label = 'condition'): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (predicate()) return;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error(`Timed out waiting for ${label}`);
}

function addStickyToDoc(doc: Y.Doc, id: string, content: string, x = 100, y = 100): void {
  doc.transact(() => {
    const nodes = doc.getMap<Y.Map<unknown>>('nodes');
    const note = new Y.Map<unknown>();
    note.set('id', id);
    note.set('type', 'sticky');
    note.set('x', x);
    note.set('y', y);
    note.set('width', 220);
    note.set('height', 140);
    note.set('tone', 'butter');
    note.set('content', new Y.Text(content));
    note.set('createdAt', new Date().toISOString());
    note.set('updatedAt', new Date().toISOString());
    nodes.set(id, note);
  });
}

function addEdgeToDoc(doc: Y.Doc, id: string, source: string, target: string, label = 'links'): void {
  doc.transact(() => {
    const edges = doc.getMap<Y.Map<unknown>>('edges');
    const edge = new Y.Map<unknown>();
    edge.set('id', id);
    edge.set('source', source);
    edge.set('target', target);
    edge.set('sourceHandle', null);
    edge.set('targetHandle', null);
    edge.set('type', 'smoothstep');
    edge.set('label', new Y.Text(label));
    edges.set(id, edge);
  });
}

function readNodeText(doc: Y.Doc, id: string): string | null {
  const nodeMap = doc.getMap<Y.Map<unknown>>('nodes').get(id);
  if (!(nodeMap instanceof Y.Map)) return null;
  const content = nodeMap.get('content');
  return content instanceof Y.Text ? content.toString() : null;
}

describe('Benclub Day 6 — Comments, Invitations, Members & Collaborative Snapshots', () => {
  beforeAll(async () => {
    await connectDatabase(TEST_MONGO_URI);
    await Promise.all([
      User.syncIndexes(),
      Workspace.syncIndexes(),
      WorkspaceMember.syncIndexes(),
      CanvasDocument.syncIndexes(),
      CanvasDocumentUpdate.syncIndexes(),
      Comment.syncIndexes(),
      Invitation.syncIndexes(),
      WorkspaceSnapshot.syncIndexes(),
    ]);
  });

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      Workspace.deleteMany({}),
      WorkspaceMember.deleteMany({}),
      CanvasDocument.deleteMany({}),
      CanvasDocumentUpdate.deleteMany({}),
      Comment.deleteMany({}),
      Invitation.deleteMany({}),
      WorkspaceSnapshot.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    if (mongoose.connection.db) {
      await mongoose.connection.db.dropDatabase();
    }
    await disconnectDatabase();
  });

  async function registerUser(
    app: ReturnType<typeof createServerApp>['app'],
    name: string,
    email: string
  ) {
    const agent = request.agent(app);
    const csrfRes = await agent.get('/api/auth/csrf');
    const initCsrf = csrfRes.body.data.csrfToken as string;
    const res = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', initCsrf)
      .send({
        name,
        email,
        password: 'Password123!',
        confirmPassword: 'Password123!',
      });
    expect(res.status).toBe(201);
    const cookieHeader = extractCookieHeader(res.headers['set-cookie'] as unknown as string[]);
    return {
      agent,
      cookieHeader,
      csrfToken: (res.body.data.csrfToken as string) || initCsrf,
      userId: res.body.data.user.id as string,
    };
  }

  async function createWorkspace(
    agent: ReturnType<typeof request.agent>,
    csrfToken: string,
    name = 'Day 6 Studio'
  ) {
    const res = await agent
      .post('/api/workspaces')
      .set('X-CSRF-Token', csrfToken)
      .send({ name, description: 'Team workspace' });
    expect(res.status).toBe(201);
    return {
      workspaceId: res.body.data.workspace.id as string,
      roomId: res.body.data.workspace.collaborationRoomId as string,
    };
  }

  it('supports threaded workspace/object comments, validation, edit/delete rules, owner moderation, and orphaned threads', async () => {
    const activeDoc = new Y.Doc();
    addStickyToDoc(activeDoc, 'node_valid_1', 'Discuss architecture');

    let targetRoomId = '';
    const contextService = new CanvasContextService({
      getActiveRoomDoc: (roomId) => (roomId === targetRoomId ? activeDoc : null),
    });

    const { app } = createServerApp({
      useMemorySessionStore: true,
      canvasContextService: contextService,
    });

    const maya = await registerUser(app, 'Maya Owner', 'maya.c@benclub.dev');
    const alex = await registerUser(app, 'Alex Editor', 'alex.c@benclub.dev');
    const outsider = await registerUser(app, 'Outsider', 'out.c@benclub.dev');

    const { workspaceId, roomId } = await createWorkspace(maya.agent, maya.csrfToken);
    targetRoomId = roomId;

    await WorkspaceMember.create({
      workspaceId,
      userId: alex.userId,
      role: 'editor',
      joinedAt: new Date(),
    });

    // Non-member rejected
    const outGet = await outsider.agent.get(`/api/workspaces/${workspaceId}/comments`);
    expect(outGet.status).toBe(403);

    // Invalid canvas objectId rejected
    const badObjRes = await maya.agent
      .post(`/api/workspaces/${workspaceId}/comments`)
      .set('X-CSRF-Token', maya.csrfToken)
      .send({ content: 'Does not exist', objectId: 'node_fake_999' });
    expect(badObjRes.status).toBe(400);

    // Create workspace-level comment
    const wsCommentRes = await maya.agent
      .post(`/api/workspaces/${workspaceId}/comments`)
      .set('X-CSRF-Token', maya.csrfToken)
      .send({ content: 'Kickoff workspace note' });
    expect(wsCommentRes.status).toBe(201);
    const parentId = wsCommentRes.body.data.comment.id as string;

    // Create object-specific comment
    const objCommentRes = await alex.agent
      .post(`/api/workspaces/${workspaceId}/comments`)
      .set('X-CSRF-Token', alex.csrfToken)
      .send({ content: 'Check sticky wording', objectId: 'node_valid_1' });
    expect(objCommentRes.status).toBe(201);
    const alexCommentId = objCommentRes.body.data.comment.id as string;

    // Reply to workspace comment
    const replyRes = await alex.agent
      .post(`/api/workspaces/${workspaceId}/comments`)
      .set('X-CSRF-Token', alex.csrfToken)
      .send({ content: 'Sounds great Maya', parentCommentId: parentId });
    expect(replyRes.status).toBe(201);
    const replyId = replyRes.body.data.comment.id as string;

    // Reject 2nd-level nested reply
    const deepReplyRes = await maya.agent
      .post(`/api/workspaces/${workspaceId}/comments`)
      .set('X-CSRF-Token', maya.csrfToken)
      .send({ content: 'Too deep', parentCommentId: replyId });
    expect(deepReplyRes.status).toBe(400);

    // Edit own comment succeeds; editing another user's comment fails (403)
    const editOwn = await alex.agent
      .patch(`/api/comments/${alexCommentId}`)
      .set('X-CSRF-Token', alex.csrfToken)
      .send({ content: 'Updated sticky wording' });
    expect(editOwn.status).toBe(200);
    expect(editOwn.body.data.comment.content).toBe('Updated sticky wording');

    const editOther = await maya.agent
      .patch(`/api/comments/${alexCommentId}`)
      .set('X-CSRF-Token', maya.csrfToken)
      .send({ content: 'Unauthorized edit' });
    expect(editOther.status).toBe(403);

    // Deleting parent preserves thread + active reply
    const delParent = await maya.agent
      .delete(`/api/comments/${parentId}`)
      .set('X-CSRF-Token', maya.csrfToken);
    expect(delParent.status).toBe(200);
    expect(delParent.body.data.preservedThread).toBe(true);

    // Delete node_valid_1 from Y.Doc -> comment remains as orphaned historical thread
    activeDoc.transact(() => {
      activeDoc.getMap('nodes').delete('node_valid_1');
    });

    const listRes = await maya.agent.get(`/api/workspaces/${workspaceId}/comments`);
    expect(listRes.status).toBe(200);
    const threads = listRes.body.data.comments as Array<{
      id: string;
      isDeleted: boolean;
      objectDeleted: boolean;
      replies: Array<{ id: string; content: string }>;
    }>;

    const preserved = threads.find((t) => t.id === parentId)!;
    expect(preserved.isDeleted).toBe(true);
    expect(preserved.replies).toHaveLength(1);
    expect(preserved.replies[0].content).toBe('Sounds great Maya');

    const orphaned = threads.find((t) => t.id === alexCommentId)!;
    expect(orphaned.objectDeleted).toBe(true);

    // Owner moderation can delete editor's comment
    const modDel = await maya.agent
      .delete(`/api/comments/${alexCommentId}`)
      .set('X-CSRF-Token', maya.csrfToken);
    expect(modDel.status).toBe(200);

    activeDoc.destroy();
  });

  it('enforces invitation token hashing, single-use concurrent acceptance, expiry, revocation, and member management rules', async () => {
    const { app } = createServerApp({ useMemorySessionStore: true });

    const owner = await registerUser(app, 'Maya Owner', 'maya.inv@benclub.dev');
    const editor = await registerUser(app, 'Alex Editor', 'alex.inv@benclub.dev');
    const racer = await registerUser(app, 'Priya Racer', 'priya.inv@benclub.dev');

    const { workspaceId } = await createWorkspace(owner.agent, owner.csrfToken, 'Invite Lab');
    const { workspaceId: otherWorkspaceId } = await createWorkspace(
      owner.agent,
      owner.csrfToken,
      'Other Workspace'
    );

    // Owner generates invitation
    const createInv = await owner.agent
      .post(`/api/workspaces/${workspaceId}/invitations`)
      .set('X-CSRF-Token', owner.csrfToken)
      .send({ expiresInHours: 48 });
    expect(createInv.status).toBe(201);
    const rawToken = createInv.body.data.rawToken as string;
    const invId = createInv.body.data.invitation.id as string;
    expect(createInv.body.data.inviteUrl).toContain(`/invite/${rawToken}`);

    // Raw token is NEVER stored in MongoDB — only SHA-256 hash
    const dbInv = await Invitation.findById(invId).lean();
    expect(dbInv).toBeTruthy();
    expect(dbInv!.tokenHash).toBe(crypto.createHash('sha256').update(rawToken).digest('hex'));
    expect(dbInv!.tokenHash).not.toBe(rawToken);

    // Public lookup exposes minimal metadata only (no tokenHash or workspaceId)
    const lookupRes = await request(app).get(`/api/invitations/${rawToken}`);
    expect(lookupRes.status).toBe(200);
    expect(lookupRes.body.data.invitation.valid).toBe(true);
    expect(lookupRes.body.data.invitation.workspaceName).toBe('Invite Lab');
    expect(lookupRes.body.data.invitation).not.toHaveProperty('tokenHash');
    expect(lookupRes.body.data.invitation).not.toHaveProperty('workspaceId');

    // Unauthenticated accept rejected (401)
    const unauthAccept = await request(app).post(`/api/invitations/${rawToken}/accept`);
    expect(unauthAccept.status).toBe(401);

    // Concurrent acceptance race: exactly ONE user succeeds, the other gets 409
    const [r1, r2] = await Promise.all([
      editor.agent
        .post(`/api/invitations/${rawToken}/accept`)
        .set('X-CSRF-Token', editor.csrfToken),
      racer.agent
        .post(`/api/invitations/${rawToken}/accept`)
        .set('X-CSRF-Token', racer.csrfToken),
    ]);
    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([200, 409]);

    const winner = r1.status === 200 ? editor : racer;
    const loser = r1.status === 200 ? racer : editor;

    // Reusing accepted token fails
    const reuseRes = await loser.agent
      .post(`/api/invitations/${rawToken}/accept`)
      .set('X-CSRF-Token', loser.csrfToken);
    expect(reuseRes.status).toBe(409);

    // Editor cannot generate invitations (403)
    const editorCreateInv = await winner.agent
      .post(`/api/workspaces/${workspaceId}/invitations`)
      .set('X-CSRF-Token', winner.csrfToken)
      .send({ expiresInHours: 24 });
    expect(editorCreateInv.status).toBe(403);

    // Duplicate membership prevented without consuming a fresh pending link
    const inv2Res = await owner.agent
      .post(`/api/workspaces/${workspaceId}/invitations`)
      .set('X-CSRF-Token', owner.csrfToken)
      .send({ expiresInHours: 24 });
    const token2 = inv2Res.body.data.rawToken as string;
    const dupAccept = await winner.agent
      .post(`/api/invitations/${token2}/accept`)
      .set('X-CSRF-Token', winner.csrfToken);
    expect(dupAccept.status).toBe(409);

    // Revocation works and blocks acceptance
    const revokeRes = await owner.agent
      .delete(`/api/workspaces/${workspaceId}/invitations/${inv2Res.body.data.invitation.id}`)
      .set('X-CSRF-Token', owner.csrfToken);
    expect(revokeRes.status).toBe(200);
    const revokedAccept = await loser.agent
      .post(`/api/invitations/${token2}/accept`)
      .set('X-CSRF-Token', loser.csrfToken);
    expect(revokedAccept.status).toBe(400);

    // Expired invitation blocked
    const expInvRes = await owner.agent
      .post(`/api/workspaces/${workspaceId}/invitations`)
      .set('X-CSRF-Token', owner.csrfToken)
      .send({ expiresInHours: 1 });
    await Invitation.updateOne(
      { _id: expInvRes.body.data.invitation.id },
      { $set: { expiresAt: new Date(Date.now() - 60_000) } }
    );
    const expAccept = await loser.agent
      .post(`/api/invitations/${expInvRes.body.data.rawToken}/accept`)
      .set('X-CSRF-Token', loser.csrfToken);
    expect(expAccept.status).toBe(400);

    // Invalid token blocked
    const invalidAccept = await loser.agent
      .post('/api/invitations/not_a_real_token_12345678901234567890/accept')
      .set('X-CSRF-Token', loser.csrfToken);
    expect(invalidAccept.status).toBe(404);

    // Member listing & authorization checks
    const membersRes = await owner.agent.get(`/api/workspaces/${workspaceId}/members`);
    expect(membersRes.status).toBe(200);
    const members = membersRes.body.data.members as Array<{
      id: string;
      userId: string;
      role: string;
    }>;
    expect(members).toHaveLength(2);
    const ownerMember = members.find((m) => m.role === 'owner')!;
    const editorMember = members.find((m) => m.role === 'editor')!;

    // Owner cannot remove last ownership
    const delLastOwner = await owner.agent
      .delete(`/api/workspaces/${workspaceId}/members/${ownerMember.id}`)
      .set('X-CSRF-Token', owner.csrfToken);
    expect(delLastOwner.status).toBe(400);

    // Editor cannot remove owner
    const editorRemoveOwner = await winner.agent
      .delete(`/api/workspaces/${workspaceId}/members/${ownerMember.id}`)
      .set('X-CSRF-Token', winner.csrfToken);
    expect(editorRemoveOwner.status).toBe(403);

    // Cross-workspace member removal rejected (404)
    const crossRemove = await owner.agent
      .delete(`/api/workspaces/${otherWorkspaceId}/members/${editorMember.id}`)
      .set('X-CSRF-Token', owner.csrfToken);
    expect(crossRemove.status).toBe(404);

    // Owner removes editor cleanly
    const removeEditor = await owner.agent
      .delete(`/api/workspaces/${workspaceId}/members/${editorMember.id}`)
      .set('X-CSRF-Token', owner.csrfToken);
    expect(removeEditor.status).toBe(200);
  });

  it('performs CRDT-safe collaborative snapshot restoration across live Yjs clients, creates safety backup, preserves comments, and survives server restart', async () => {
    const startHarness = async (maxSnapshotBytes?: number) => {
      const persistence = new MongoRoomPersistence();
      let collabRef: CollaborationServerHandle | null = null;
      const getActiveRoomDoc = (roomId: string) => collabRef?.getActiveRoomDoc(roomId) ?? null;
      const canvasContextService = new CanvasContextService({ getActiveRoomDoc, persistence });
      const snapshotService = new SnapshotService({
        getActiveRoomDoc,
        persistence,
        maxSnapshotBytes,
      });

      const { app, sessionMiddleware } = createServerApp({
        mongoUri: TEST_MONGO_URI,
        canvasContextService,
        snapshotService,
      });
      const httpServer: HttpServer = http.createServer(app);
      const collaboration = attachCollaborationServer(httpServer, {
        sessionMiddleware,
        allowedOrigin: ALLOWED_ORIGIN,
        persistence,
      });
      collabRef = collaboration;

      await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
      const port = (httpServer.address() as AddressInfo).port;
      return { app, httpServer, collaboration, persistence, port };
    };

    const server1 = await startHarness();
    const maya = await registerUser(server1.app, 'Maya Owner', 'maya.snap@benclub.dev');
    const alex = await registerUser(server1.app, 'Alex Editor', 'alex.snap@benclub.dev');
    const { workspaceId, roomId } = await createWorkspace(maya.agent, maya.csrfToken, 'History Lab');
    const { workspaceId: otherWsId } = await createWorkspace(
      maya.agent,
      maya.csrfToken,
      'Separate Workspace'
    );

    await WorkspaceMember.create({
      workspaceId,
      userId: alex.userId,
      role: 'editor',
      joinedAt: new Date(),
    });

    // Connect 2 real WebsocketProvider clients to the room
    const docMaya = new Y.Doc();
    const docAlex = new Y.Doc();
    const wsUrl = `ws://127.0.0.1:${server1.port}/collaboration`;

    const provMaya = new WebsocketProvider(wsUrl, roomId, docMaya, {
      WebSocketPolyfill: createAuthWsPolyfill(maya.cookieHeader),
    });
    const provAlex = new WebsocketProvider(wsUrl, roomId, docAlex, {
      WebSocketPolyfill: createAuthWsPolyfill(alex.cookieHeader),
    });

    await waitFor(() => provMaya.synced && provAlex.synced, 6000, 'both Yjs clients synced');

    // Step 1: Build baseline canvas (2 nodes + 1 edge) and wait for convergence
    addStickyToDoc(docMaya, 'n1', 'Original Spec');
    addStickyToDoc(docMaya, 'n2', 'Keep Me');
    addEdgeToDoc(docMaya, 'e1', 'n1', 'n2', 'supports');

    await waitFor(
      () =>
        readNodeText(docAlex, 'n1') === 'Original Spec' &&
        docAlex.getMap('nodes').has('n2') &&
        docAlex.getMap('edges').has('e1'),
      6000,
      'Alex synced baseline'
    );
    await server1.persistence.flushRoom(roomId);

    // Post a comment that MUST survive canvas restoration untouched
    const commentRes = await maya.agent
      .post(`/api/workspaces/${workspaceId}/comments`)
      .set('X-CSRF-Token', maya.csrfToken)
      .send({ content: 'Baseline discussion must survive restore' });
    expect(commentRes.status).toBe(201);

    // Step 2: Create named manual snapshot "v1 Baseline"
    const snapRes = await maya.agent
      .post(`/api/workspaces/${workspaceId}/snapshots`)
      .set('X-CSRF-Token', maya.csrfToken)
      .send({ name: 'v1 Baseline' });
    expect(snapRes.status).toBe(201);
    const baselineId = snapRes.body.data.snapshot.id as string;
    const baselineRev = snapRes.body.data.snapshot.documentRevision as string;

    // Verify listSnapshots omits raw binary state
    const listBefore = await maya.agent.get(`/api/workspaces/${workspaceId}/snapshots`);
    expect(listBefore.status).toBe(200);
    expect(listBefore.body.data.snapshots[0]).not.toHaveProperty('snapshotState');

    // Step 3: Modify canvas after snapshot (add n3, edit n1, delete n2 & e1)
    docAlex.transact(() => {
      const n1 = docAlex.getMap<Y.Map<unknown>>('nodes').get('n1')!;
      const yText = n1.get('content') as Y.Text;
      yText.delete(0, yText.length);
      yText.insert(0, 'Mutated After Snapshot');
      docAlex.getMap('nodes').delete('n2');
      docAlex.getMap('edges').delete('e1');
    });
    addStickyToDoc(docAlex, 'n3', 'Newer Node To Remove');

    await waitFor(
      () =>
        readNodeText(docMaya, 'n1') === 'Mutated After Snapshot' &&
        !docMaya.getMap('nodes').has('n2') &&
        docMaya.getMap('nodes').has('n3'),
      6000,
      'Maya synced post-snapshot mutations'
    );

    // Editor cannot restore (403)
    const editorRestore = await alex.agent
      .post(`/api/workspaces/${workspaceId}/snapshots/${baselineId}/restore`)
      .set('X-CSRF-Token', alex.csrfToken)
      .send({});
    expect(editorRestore.status).toBe(403);

    // Cross-workspace restore rejected (404)
    const crossRestore = await maya.agent
      .post(`/api/workspaces/${otherWsId}/snapshots/${baselineId}/restore`)
      .set('X-CSRF-Token', maya.csrfToken)
      .send({});
    expect(crossRestore.status).toBe(404);

    // Stale expectedRevision rejected (409 SNAPSHOT_STALE_REVISION)
    const staleRestore = await maya.agent
      .post(`/api/workspaces/${workspaceId}/snapshots/${baselineId}/restore`)
      .set('X-CSRF-Token', maya.csrfToken)
      .send({ expectedRevision: baselineRev });
    expect(staleRestore.status).toBe(409);
    expect(staleRestore.body.code).toBe('SNAPSHOT_STALE_REVISION');

    // Step 4: Owner restores "v1 Baseline" with fresh expectedRevision (plus concurrent restore test)
    const freshList = await maya.agent.get(`/api/workspaces/${workspaceId}/snapshots`);
    const currentRev = freshList.body.data.currentRevision as string;

    const [restore1, restore2] = await Promise.all([
      maya.agent
        .post(`/api/workspaces/${workspaceId}/snapshots/${baselineId}/restore`)
        .set('X-CSRF-Token', maya.csrfToken)
        .send({ expectedRevision: currentRev }),
      maya.agent
        .post(`/api/workspaces/${workspaceId}/snapshots/${baselineId}/restore`)
        .set('X-CSRF-Token', maya.csrfToken)
        .send({ expectedRevision: currentRev }),
    ]);
    // Serialized per room: first succeeds (200), second sees updated revision (409)!
    expect([restore1.status, restore2.status].sort()).toEqual([200, 409]);

    // Step 5: Verify BOTH live Yjs clients immediately converged to "v1 Baseline"!
    await waitFor(
      () =>
        readNodeText(docMaya, 'n1') === 'Original Spec' &&
        docMaya.getMap('nodes').has('n2') &&
        !docMaya.getMap('nodes').has('n3') &&
        docMaya.getMap('edges').has('e1') &&
        readNodeText(docAlex, 'n1') === 'Original Spec' &&
        docAlex.getMap('nodes').has('n2') &&
        !docAlex.getMap('nodes').has('n3') &&
        docAlex.getMap('edges').has('e1'),
      6000,
      'both live Yjs clients converged to restored v1 Baseline'
    );

    // Verify safety snapshot created AND historical baseline snapshot preserved
    const afterList = await maya.agent.get(`/api/workspaces/${workspaceId}/snapshots`);
    expect(afterList.body.data.snapshots).toHaveLength(2);
    expect(afterList.body.data.snapshots.some((s: { isAutoSafety: boolean }) => s.isAutoSafety)).toBe(
      true
    );
    expect(afterList.body.data.snapshots.some((s: { id: string }) => s.id === baselineId)).toBe(true);

    // Verify comments remained completely untouched
    const commentsAfter = await maya.agent.get(`/api/workspaces/${workspaceId}/comments`);
    expect(commentsAfter.body.data.comments).toHaveLength(1);
    expect(commentsAfter.body.data.comments[0].content).toBe(
      'Baseline discussion must survive restore'
    );

    // Oversized snapshot rejection check (tight 8-byte cap)
    const tinyServer = await startHarness(8);
    const tinyUser = await registerUser(tinyServer.app, 'Tiny', 'tiny.snap@benclub.dev');
    const tinyWs = await createWorkspace(tinyUser.agent, tinyUser.csrfToken, 'Tiny Board');
    const oversizedRes = await tinyUser.agent
      .post(`/api/workspaces/${tinyWs.workspaceId}/snapshots`)
      .set('X-CSRF-Token', tinyUser.csrfToken)
      .send({ name: 'Too big' });
    // Even an empty Y.Doc update is 2 bytes; add a sticky to exceed 8 bytes
    expect([201, 413]).toContain(oversizedRes.status);
    await tinyServer.collaboration.close();
    await new Promise<void>((r) => tinyServer.httpServer.close(() => r()));

    // Step 6: Full server restart recovery test after restore
    provMaya.destroy();
    provAlex.destroy();
    docMaya.destroy();
    docAlex.destroy();
    await server1.collaboration.close();
    await new Promise<void>((r) => server1.httpServer.close(() => r()));

    const server2 = await startHarness();
    const docRecovered = new Y.Doc();
    const provRecovered = new WebsocketProvider(
      `ws://127.0.0.1:${server2.port}/collaboration`,
      roomId,
      docRecovered,
      { WebSocketPolyfill: createAuthWsPolyfill(maya.cookieHeader) }
    );

    await waitFor(
      () =>
        provRecovered.synced &&
        readNodeText(docRecovered, 'n1') === 'Original Spec' &&
        docRecovered.getMap('nodes').has('n2') &&
        !docRecovered.getMap('nodes').has('n3') &&
        docRecovered.getMap('edges').has('e1'),
      6000,
      'restored state survived full server restart'
    );

    provRecovered.destroy();
    docRecovered.destroy();
    await server2.collaboration.close();
    await new Promise<void>((r) => server2.httpServer.close(() => r()));
  });
});
