import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { User } from '../src/models/user.model.js';
import { Workspace } from '../src/models/workspace.model.js';
import { WorkspaceMember } from '../src/models/workspace-member.model.js';

const TEST_MONGO_URI = 'mongodb://127.0.0.1:27017/benclub_test';

function extractCookieValue(setCookieHeaders: string[] | undefined, cookieName: string): string | null {
  if (!setCookieHeaders) return null;
  for (const header of setCookieHeaders) {
    const match = header.match(new RegExp(`^${cookieName.replace('.', '\\.')}=([^;]+)`));
    if (match) return decodeURIComponent(match[1]);
  }
  return null;
}

async function fetchCsrf(agent: ReturnType<typeof request.agent>): Promise<string> {
  const res = await agent.get('/api/auth/csrf');
  expect(res.status).toBe(200);
  return res.body.data.csrfToken as string;
}

describe('Benclub Day 1 API — Authentication & Workspaces', () => {
  const app = createApp({ mongoUri: TEST_MONGO_URI, useMemorySessionStore: true });

  beforeAll(async () => {
    await connectDatabase(TEST_MONGO_URI);
    await Promise.all([User.syncIndexes(), Workspace.syncIndexes(), WorkspaceMember.syncIndexes()]);
  });

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      Workspace.deleteMany({}),
      WorkspaceMember.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    if (mongoose.connection.db) {
      await mongoose.connection.db.dropDatabase();
    }
    await disconnectDatabase();
  });

  it('returns service health status', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
    expect(res.body.data.database).toBe('connected');
  });

  describe('Authentication', () => {
    it('registers a user, hashes password securely, sets HttpOnly session cookie, and hides passwordHash', async () => {
      const agent = request.agent(app);
      const csrfToken = await fetchCsrf(agent);

      const res = await agent
        .post('/api/auth/register')
        .set('X-CSRF-Token', csrfToken)
        .send({
          name: 'Maya Lin',
          email: '  Maya.Lin@Example.COM ',
          password: 'CorrectHorse99!',
          confirmPassword: 'CorrectHorse99!',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.email).toBe('maya.lin@example.com');
      expect(res.body.data.user.name).toBe('Maya Lin');
      expect(res.body.data.user).not.toHaveProperty('passwordHash');

      const setCookies = res.headers['set-cookie'] as unknown as string[] | undefined;
      const sessionCookieHeader = setCookies?.find((c) => c.startsWith('benclub.sid='));
      expect(sessionCookieHeader).toBeDefined();
      expect(sessionCookieHeader).toContain('HttpOnly');
      expect(sessionCookieHeader).toContain('SameSite=Lax');

      // Verify password hash in MongoDB is a bcrypt hash, never plaintext
      const dbUser = await User.findOne({ email: 'maya.lin@example.com' }).select('+passwordHash');
      expect(dbUser).not.toBeNull();
      expect(dbUser!.passwordHash).not.toBe('CorrectHorse99!');
      expect(dbUser!.passwordHash.startsWith('$2')).toBe(true);

      // Session works on GET /api/auth/me
      const meRes = await agent.get('/api/auth/me');
      expect(meRes.status).toBe(200);
      expect(meRes.body.data.user.email).toBe('maya.lin@example.com');
    });

    it('rejects duplicate email registration (case-insensitive)', async () => {
      const agent = request.agent(app);
      const csrf1 = await fetchCsrf(agent);

      const first = await agent
        .post('/api/auth/register')
        .set('X-CSRF-Token', csrf1)
        .send({
          name: 'Alex Rivera',
          email: 'alex@benclub.dev',
          password: 'Password123!',
          confirmPassword: 'Password123!',
        });
      expect(first.status).toBe(201);

      const agent2 = request.agent(app);
      const csrf2 = await fetchCsrf(agent2);
      const second = await agent2
        .post('/api/auth/register')
        .set('X-CSRF-Token', csrf2)
        .send({
          name: 'Alex Clone',
          email: 'ALEX@BENCLUB.DEV',
          password: 'Password123!',
          confirmPassword: 'Password123!',
        });

      expect(second.status).toBe(409);
      expect(second.body.success).toBe(false);
    });

    it('rejects invalid registration input with field validation errors', async () => {
      const agent = request.agent(app);
      const csrfToken = await fetchCsrf(agent);

      const res = await agent
        .post('/api/auth/register')
        .set('X-CSRF-Token', csrfToken)
        .send({
          name: 'A',
          email: 'not-an-email',
          password: 'short',
          confirmPassword: 'different',
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.errors).toBeDefined();
      expect(res.body.errors.name).toBeDefined();
      expect(res.body.errors.email).toBeDefined();
      expect(res.body.errors.password).toBeDefined();
      expect(res.body.errors.confirmPassword).toBeDefined();
    });

    it('rejects state-changing requests missing CSRF token', async () => {
      const res = await request(app).post('/api/auth/login').send({
        email: 'nobody@benclub.dev',
        password: 'Password123!',
      });
      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });

    it('logs in with valid credentials, regenerates session ID, and rejects invalid credentials generically', async () => {
      const regAgent = request.agent(app);
      const regCsrf = await fetchCsrf(regAgent);
      await regAgent
        .post('/api/auth/register')
        .set('X-CSRF-Token', regCsrf)
        .send({
          name: 'Priya Nair',
          email: 'priya@benclub.dev',
          password: 'StrongPassword42!',
          confirmPassword: 'StrongPassword42!',
        });

      // Failed login: wrong password
      const failAgent = request.agent(app);
      const failCsrf = await fetchCsrf(failAgent);
      const wrongPass = await failAgent
        .post('/api/auth/login')
        .set('X-CSRF-Token', failCsrf)
        .send({ email: 'priya@benclub.dev', password: 'WrongPassword!' });

      // Failed login: unknown account
      const unknownAccount = await failAgent
        .post('/api/auth/login')
        .set('X-CSRF-Token', failCsrf)
        .send({ email: 'nonexistent@benclub.dev', password: 'WrongPassword!' });

      expect(wrongPass.status).toBe(401);
      expect(unknownAccount.status).toBe(401);
      expect(wrongPass.body.message).toBe(unknownAccount.body.message);

      // Valid login
      const loginRes = await failAgent
        .post('/api/auth/login')
        .set('X-CSRF-Token', failCsrf)
        .send({ email: 'PRIYA@benclub.dev', password: 'StrongPassword42!' });

      expect(loginRes.status).toBe(200);
      expect(loginRes.body.data.user.email).toBe('priya@benclub.dev');

      const sid1 = extractCookieValue(
        loginRes.headers['set-cookie'] as unknown as string[] | undefined,
        'benclub.sid'
      );
      const newCsrf = loginRes.body.data.csrfToken as string;

      // Second login on same agent regenerates session ID
      const reloginRes = await failAgent
        .post('/api/auth/login')
        .set('X-CSRF-Token', newCsrf)
        .send({ email: 'priya@benclub.dev', password: 'StrongPassword42!' });

      expect(reloginRes.status).toBe(200);
      const sid2 = extractCookieValue(
        reloginRes.headers['set-cookie'] as unknown as string[] | undefined,
        'benclub.sid'
      );
      expect(sid1).toBeTruthy();
      expect(sid2).toBeTruthy();
      expect(sid2).not.toBe(sid1);
    });

    it('invalidates session on logout and rejects unauthenticated access to protected routes', async () => {
      const unauthMe = await request(app).get('/api/auth/me');
      expect(unauthMe.status).toBe(401);

      const unauthWorkspaces = await request(app).get('/api/workspaces');
      expect(unauthWorkspaces.status).toBe(401);

      const agent = request.agent(app);
      const csrf = await fetchCsrf(agent);
      const reg = await agent
        .post('/api/auth/register')
        .set('X-CSRF-Token', csrf)
        .send({
          name: 'Sam Chen',
          email: 'sam@benclub.dev',
          password: 'Password123!',
          confirmPassword: 'Password123!',
        });
      const authedCsrf = reg.body.data.csrfToken as string;

      const logoutRes = await agent.post('/api/auth/logout').set('X-CSRF-Token', authedCsrf);
      expect(logoutRes.status).toBe(200);

      const meAfterLogout = await agent.get('/api/auth/me');
      expect(meAfterLogout.status).toBe(401);
    });
  });

  describe('Workspaces & Authorization', () => {
    async function createAuthenticatedUser(name: string, email: string) {
      const agent = request.agent(app);
      const csrf = await fetchCsrf(agent);
      const res = await agent
        .post('/api/auth/register')
        .set('X-CSRF-Token', csrf)
        .send({
          name,
          email,
          password: 'Password123!',
          confirmPassword: 'Password123!',
        });
      expect(res.status).toBe(201);
      return {
        agent,
        user: res.body.data.user as { id: string; name: string; email: string },
        csrfToken: res.body.data.csrfToken as string,
      };
    }

    it('creates a workspace, creates owner membership, and lists authorized workspaces', async () => {
      const owner = await createAuthenticatedUser('Owner User', 'owner@benclub.dev');

      const createRes = await owner.agent
        .post('/api/workspaces')
        .set('X-CSRF-Token', owner.csrfToken)
        .send({
          name: 'Q3 Architecture Board',
          description: 'System diagram and migration plan',
        });

      expect(createRes.status).toBe(201);
      const workspace = createRes.body.data.workspace;
      expect(workspace.name).toBe('Q3 Architecture Board');
      expect(workspace.description).toBe('System diagram and migration plan');
      expect(workspace.role).toBe('owner');
      expect(workspace.memberCount).toBe(1);
      expect(workspace.collaborationRoomId).toMatch(/^ws_/);

      // Verify owner membership record exists in MongoDB
      const membership = await WorkspaceMember.findOne({
        workspaceId: workspace.id,
        userId: owner.user.id,
      });
      expect(membership).not.toBeNull();
      expect(membership!.role).toBe('owner');

      // Listing returns the workspace
      const listRes = await owner.agent.get('/api/workspaces');
      expect(listRes.status).toBe(200);
      expect(listRes.body.data.workspaces).toHaveLength(1);
      expect(listRes.body.data.workspaces[0].id).toBe(workspace.id);

      // Search filters workspaces
      const searchMiss = await owner.agent.get('/api/workspaces?search=Unrelated');
      expect(searchMiss.status).toBe(200);
      expect(searchMiss.body.data.workspaces).toHaveLength(0);
    });

    it('prevents non-members from accessing private workspaces', async () => {
      const owner = await createAuthenticatedUser('Owner One', 'owner1@benclub.dev');
      const outsider = await createAuthenticatedUser('Outsider', 'outsider@benclub.dev');

      const createRes = await owner.agent
        .post('/api/workspaces')
        .set('X-CSRF-Token', owner.csrfToken)
        .send({ name: 'Private Roadmap' });
      const workspaceId = createRes.body.data.workspace.id as string;

      // Outsider sees empty workspace list
      const outsiderList = await outsider.agent.get('/api/workspaces');
      expect(outsiderList.status).toBe(200);
      expect(outsiderList.body.data.workspaces).toHaveLength(0);

      // Outsider cannot GET private workspace
      const outsiderGet = await outsider.agent.get(`/api/workspaces/${workspaceId}`);
      expect(outsiderGet.status).toBe(403);

      // Outsider cannot PATCH private workspace
      const outsiderPatch = await outsider.agent
        .patch(`/api/workspaces/${workspaceId}`)
        .set('X-CSRF-Token', outsider.csrfToken)
        .send({ name: 'Hijacked' });
      expect(outsiderPatch.status).toBe(403);
    });

    it('allows editors to view a workspace but blocks them from owner-only updates', async () => {
      const owner = await createAuthenticatedUser('Lead Designer', 'lead@benclub.dev');
      const editor = await createAuthenticatedUser('Team Editor', 'editor@benclub.dev');

      const createRes = await owner.agent
        .post('/api/workspaces')
        .set('X-CSRF-Token', owner.csrfToken)
        .send({ name: 'Design System Sprint', description: 'Token review' });
      const workspaceId = createRes.body.data.workspace.id as string;

      // Grant editor membership directly in DB (invitation flow ships in a later milestone)
      await WorkspaceMember.create({
        workspaceId,
        userId: editor.user.id,
        role: 'editor',
        joinedAt: new Date(),
      });

      // Editor sees the workspace in their list with role 'editor'
      const editorList = await editor.agent.get('/api/workspaces');
      expect(editorList.status).toBe(200);
      expect(editorList.body.data.workspaces).toHaveLength(1);
      expect(editorList.body.data.workspaces[0].role).toBe('editor');
      expect(editorList.body.data.workspaces[0].memberCount).toBe(2);

      // Editor can retrieve workspace details
      const editorGet = await editor.agent.get(`/api/workspaces/${workspaceId}`);
      expect(editorGet.status).toBe(200);
      expect(editorGet.body.data.workspace.role).toBe('editor');
      expect(editorGet.body.data.workspace.members).toHaveLength(2);

      // Editor is rejected from owner-only PATCH
      const editorPatch = await editor.agent
        .patch(`/api/workspaces/${workspaceId}`)
        .set('X-CSRF-Token', editor.csrfToken)
        .send({ name: 'Renamed by Editor' });
      expect(editorPatch.status).toBe(403);

      // Owner can successfully PATCH workspace metadata
      const ownerPatch = await owner.agent
        .patch(`/api/workspaces/${workspaceId}`)
        .set('X-CSRF-Token', owner.csrfToken)
        .send({ name: 'Design System Sprint v2', description: 'Updated scope' });
      expect(ownerPatch.status).toBe(200);
      expect(ownerPatch.body.data.workspace.name).toBe('Design System Sprint v2');
      expect(ownerPatch.body.data.workspace.description).toBe('Updated scope');
    });
  });
});
