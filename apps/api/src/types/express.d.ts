import type { SafeUser } from '../models/user.model.js';
import type { WorkspaceRole } from '../models/workspace-member.model.js';

declare module 'express-session' {
  interface SessionData {
    userId?: string;
  }
}

declare global {
  namespace Express {
    interface Request {
      requestId?: string;
      currentUser?: SafeUser;
      workspaceMembership?: {
        workspaceId: string;
        userId: string;
        role: WorkspaceRole;
      };
    }
  }
}

export {};
