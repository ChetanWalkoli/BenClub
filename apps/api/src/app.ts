import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express, type RequestHandler } from 'express';
import session from 'express-session';
import MongoStore from 'connect-mongo';
import helmet from 'helmet';
import { getDatabaseHealth } from './config/database.js';
import { env } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import type { CreateAIRateLimiterOptions } from './middleware/rate-limit.js';
import { createAIRouter } from './modules/ai/ai.routes.js';
import { CanvasContextService } from './modules/ai/canvas-context.service.js';
import type { StructuredAIProvider } from './modules/ai/gemini.client.js';
import { SESSION_COOKIE_NAME } from './modules/auth/auth.controller.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { createCommentRouters } from './modules/comments/comment.routes.js';
import {
  publicInvitationsRouter,
  workspaceInvitationsRouter,
} from './modules/invitations/invitation.routes.js';
import { createSnapshotRouter } from './modules/snapshots/snapshot.routes.js';
import { SnapshotService } from './modules/snapshots/snapshot.service.js';
import { createWorkspaceRouter } from './modules/workspaces/workspace.routes.js';
import { sendSuccess } from './utils/api-response.js';

export interface CreateAppOptions {
  mongoUri?: string;
  useMemorySessionStore?: boolean;
  canvasContextService?: CanvasContextService;
  snapshotService?: SnapshotService;
  onMemberRemoved?: (roomId: string, userId: string) => void;
  aiProvider?: StructuredAIProvider;
  aiRateLimitOptions?: CreateAIRateLimiterOptions;
  aiMaxPromptLength?: number;
}

export interface ServerAppContext {
  app: Express;
  sessionMiddleware: RequestHandler;
}

export function createServerApp(options: CreateAppOptions = {}): ServerAppContext {
  const app = express();

  if (env.NODE_ENV === 'production') {
    app.set('trust proxy', 1);
  }

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'same-site' },
    })
  );

  app.use(
    cors({
      origin: env.WEB_ORIGIN,
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'X-CSRF-Token'],
    })
  );

  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  const sessionStore = options.useMemorySessionStore
    ? undefined
    : MongoStore.create({
        mongoUrl: options.mongoUri ?? env.MONGODB_URI,
        collectionName: 'sessions',
        ttl: 60 * 60 * 24 * 7, // 7 days
        autoRemove: 'native',
      });

  const sessionMiddleware = session({
    name: SESSION_COOKIE_NAME,
    secret: env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    store: sessionStore,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.COOKIE_SECURE,
      maxAge: 1000 * 60 * 60 * 24 * 7, // 7 days
      path: '/',
    },
  });

  app.use(sessionMiddleware);

  app.get('/api/health', (_req, res) => {
    sendSuccess(
      res,
      200,
      {
        status: 'ok',
        database: getDatabaseHealth(),
        timestamp: new Date().toISOString(),
      },
      'Service healthy'
    );
  });

  const canvasContextService = options.canvasContextService ?? new CanvasContextService();
  const snapshotService = options.snapshotService ?? new SnapshotService();
  const { workspaceCommentsRouter, commentsRouter } = createCommentRouters(canvasContextService);

  app.use('/api/auth', authRouter);
  app.use('/api/workspaces', createWorkspaceRouter({ onMemberRemoved: options.onMemberRemoved }));
  app.use('/api/workspaces', workspaceCommentsRouter);
  app.use('/api/workspaces', workspaceInvitationsRouter);
  app.use('/api/workspaces', createSnapshotRouter(snapshotService));
  app.use('/api/comments', commentsRouter);
  app.use('/api/invitations', publicInvitationsRouter);
  app.use(
    '/api/ai',
    createAIRouter({
      contextService: canvasContextService,
      provider: options.aiProvider,
      rateLimitOptions: options.aiRateLimitOptions,
      maxPromptLength: options.aiMaxPromptLength,
    })
  );

  app.use(notFoundHandler);
  app.use(errorHandler);

  return { app, sessionMiddleware };
}

export function createApp(options: CreateAppOptions = {}): Express {
  return createServerApp(options).app;
}
