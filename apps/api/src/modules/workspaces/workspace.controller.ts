import type { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../utils/api-response.js';
import * as workspaceService from './workspace.service.js';
import type {
  CreateWorkspaceInput,
  ListWorkspacesQuery,
  UpdateWorkspaceInput,
} from './workspace.validation.js';

export async function create(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const input = req.body as CreateWorkspaceInput;
    const workspace = await workspaceService.createWorkspace(req.currentUser!.id, input);
    sendSuccess(res, 201, { workspace }, 'Workspace created successfully');
  } catch (err) {
    next(err);
  }
}

export async function list(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const query = req.query as ListWorkspacesQuery;
    const workspaces = await workspaceService.listUserWorkspaces(req.currentUser!.id, query.search);
    sendSuccess(res, 200, { workspaces }, 'Workspaces retrieved successfully');
  } catch (err) {
    next(err);
  }
}

export async function getById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const membership = req.workspaceMembership!;
    const workspace = await workspaceService.getWorkspaceDetail(membership.workspaceId, membership.role);
    sendSuccess(res, 200, { workspace }, 'Workspace retrieved successfully');
  } catch (err) {
    next(err);
  }
}

export async function update(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const membership = req.workspaceMembership!;
    const input = req.body as UpdateWorkspaceInput;
    const workspace = await workspaceService.updateWorkspace(
      membership.workspaceId,
      membership.role,
      input
    );
    sendSuccess(res, 200, { workspace }, 'Workspace updated successfully');
  } catch (err) {
    next(err);
  }
}

export async function listMembers(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const membership = req.workspaceMembership!;
    const members = await workspaceService.listWorkspaceMembers(membership.workspaceId);
    sendSuccess(res, 200, { members }, 'Workspace members retrieved successfully');
  } catch (err) {
    next(err);
  }
}

export function createRemoveMemberHandler(
  onMemberRemoved?: (roomId: string, userId: string) => void
) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const membership = req.workspaceMembership!;
      const result = await workspaceService.removeWorkspaceMember(
        membership.workspaceId,
        req.params.memberId,
        { userId: membership.userId, role: membership.role }
      );
      onMemberRemoved?.(result.roomId, result.removedUserId);
      sendSuccess(
        res,
        200,
        {
          removedMemberId: result.removedMemberId,
          selfRemoved: result.selfRemoved,
        },
        result.selfRemoved ? 'Left workspace' : 'Member removed from workspace'
      );
    } catch (err) {
      next(err);
    }
  };
}
