import type { IncomingMessage } from 'node:http';
import type { Request, RequestHandler, Response } from 'express';
import { User } from '../../models/user.model.js';
import { Workspace } from '../../models/workspace.model.js';
import { WorkspaceMember } from '../../models/workspace-member.model.js';
import type { AuthenticatedCollaborator, AuthorizedUpgradeContext } from './collaboration.types.js';

// Restrained archival collaborator palette (calibrated for both light and dark canvases)
const COLLABORATOR_PALETTE = [
  '#0f6b61', // Archival teal
  '#b45309', // Warm ochre
  '#2563eb', // Drafting cobalt
  '#9f1239', // Archival crimson
  '#4d7c0f', // Drafting moss
  '#6d28d9', // Muted plum
] as const;

export function pickCollaboratorColor(userId: string): string {
  let hash = 0;
  for (let i = 0; i < userId.length; i += 1) {
    hash = (hash * 31 + userId.charCodeAt(i)) >>> 0;
  }
  return COLLABORATOR_PALETTE[hash % COLLABORATOR_PALETTE.length];
}

const ROOM_PATH_REGEX = /^\/collaboration\/(ws_[a-zA-Z0-9_-]{8,80})\/?$/;

export function extractRoomIdFromUrl(rawUrl: string | undefined): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl, 'http://localhost');
    const match = parsed.pathname.match(ROOM_PATH_REGEX);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

export function isWebSocketOriginAllowed(
  originHeader: string | undefined,
  allowedOrigin: string
): boolean {
  // Non-browser clients (e.g. Node integration tests) omit Origin; browsers always send it.
  if (!originHeader) {
    return true;
  }
  try {
    return new URL(originHeader).origin === new URL(allowedOrigin).origin;
  } catch {
    return false;
  }
}

export type UpgradeAuthResult =
  | { ok: true; context: AuthorizedUpgradeContext }
  | { ok: false; statusCode: 400 | 401 | 403; reason: string };

function runSessionMiddleware(
  req: IncomingMessage,
  sessionMiddleware: RequestHandler
): Promise<void> {
  return new Promise((resolve, reject) => {
    const mockRes = {
      getHeader: () => undefined,
      setHeader: () => undefined,
      end: () => undefined,
    } as unknown as Response;

    sessionMiddleware(req as unknown as Request, mockRes, (err?: unknown) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

export async function authenticateUpgradeRequest(
  req: IncomingMessage,
  sessionMiddleware: RequestHandler,
  allowedOrigin: string
): Promise<UpgradeAuthResult> {
  if (!isWebSocketOriginAllowed(req.headers.origin, allowedOrigin)) {
    return { ok: false, statusCode: 403, reason: 'Invalid WebSocket origin' };
  }

  const roomId = extractRoomIdFromUrl(req.url);
  if (!roomId) {
    return { ok: false, statusCode: 400, reason: 'Invalid collaboration room path' };
  }

  try {
    await runSessionMiddleware(req, sessionMiddleware);
  } catch {
    return { ok: false, statusCode: 401, reason: 'Session validation failed' };
  }

  const expressReq = req as unknown as Request;
  const userId = expressReq.session?.userId;
  if (!userId) {
    return { ok: false, statusCode: 401, reason: 'Authentication required' };
  }

  const user = await User.findById(userId).select('name email').lean();
  if (!user) {
    return { ok: false, statusCode: 401, reason: 'Session user not found' };
  }

  const workspace = await Workspace.findOne({ collaborationRoomId: roomId })
    .select('_id collaborationRoomId')
    .lean();

  // Do not disclose whether a room exists to unauthorized callers
  if (!workspace) {
    return { ok: false, statusCode: 403, reason: 'Workspace access denied' };
  }

  const membership = await WorkspaceMember.findOne({
    workspaceId: workspace._id,
    userId: user._id,
  })
    .select('role')
    .lean();

  if (!membership || (membership.role !== 'owner' && membership.role !== 'editor')) {
    return { ok: false, statusCode: 403, reason: 'Workspace access denied' };
  }

  const collaborator: AuthenticatedCollaborator = {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: membership.role,
    color: pickCollaboratorColor(user._id.toString()),
  };

  return {
    ok: true,
    context: {
      roomId,
      workspaceId: workspace._id.toString(),
      collaborator,
    },
  };
}
