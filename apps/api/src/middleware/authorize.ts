import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { Workspace } from '../models/workspace.model.js';
import { WorkspaceMember, type WorkspaceRole } from '../models/workspace-member.model.js';
import { BadRequestError, ForbiddenError, NotFoundError, UnauthorizedError } from '../utils/errors.js';

export function requireWorkspaceRole(allowedRoles: WorkspaceRole[]) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.currentUser) {
        next(new UnauthorizedError('Authentication required'));
        return;
      }

      const workspaceId = req.params.id;
      if (!workspaceId || !mongoose.Types.ObjectId.isValid(workspaceId)) {
        next(new BadRequestError('Invalid workspace identifier'));
        return;
      }

      const workspaceExists = await Workspace.exists({ _id: workspaceId });
      if (!workspaceExists) {
        next(new NotFoundError('Workspace not found'));
        return;
      }

      const membership = await WorkspaceMember.findOne({
        workspaceId,
        userId: req.currentUser.id,
      });

      if (!membership) {
        next(new ForbiddenError('You do not have access to this workspace'));
        return;
      }

      if (!allowedRoles.includes(membership.role)) {
        next(new ForbiddenError('Insufficient workspace permissions for this action'));
        return;
      }

      req.workspaceMembership = {
        workspaceId: membership.workspaceId.toString(),
        userId: membership.userId.toString(),
        role: membership.role,
      };

      next();
    } catch (err) {
      next(err);
    }
  };
}
