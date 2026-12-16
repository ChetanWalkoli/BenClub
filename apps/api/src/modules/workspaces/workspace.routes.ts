import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { requireWorkspaceRole } from '../../middleware/authorize.js';
import { csrfProtection } from '../../middleware/csrf.js';
import { validate } from '../../middleware/validate.js';
import * as workspaceController from './workspace.controller.js';
import {
  createWorkspaceSchema,
  listWorkspacesQuerySchema,
  updateWorkspaceSchema,
} from './workspace.validation.js';

export interface CreateWorkspaceRouterOptions {
  onMemberRemoved?: (roomId: string, userId: string) => void;
}

export function createWorkspaceRouter(options: CreateWorkspaceRouterOptions = {}): Router {
  const router = Router();

  router.use(authenticate);

  router.post('/', csrfProtection, validate(createWorkspaceSchema), workspaceController.create);
  router.get('/', validate(listWorkspacesQuerySchema, 'query'), workspaceController.list);
  router.get('/:id', requireWorkspaceRole(['owner', 'editor']), workspaceController.getById);
  router.patch(
    '/:id',
    csrfProtection,
    requireWorkspaceRole(['owner']),
    validate(updateWorkspaceSchema),
    workspaceController.update
  );

  // Member management (Day 6)
  router.get(
    '/:id/members',
    requireWorkspaceRole(['owner', 'editor']),
    workspaceController.listMembers
  );
  router.delete(
    '/:id/members/:memberId',
    csrfProtection,
    requireWorkspaceRole(['owner', 'editor']),
    workspaceController.createRemoveMemberHandler(options.onMemberRemoved)
  );

  return router;
}

export const workspaceRouter = createWorkspaceRouter();
