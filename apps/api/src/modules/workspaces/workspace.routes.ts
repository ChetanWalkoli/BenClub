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

export const workspaceRouter = Router();

workspaceRouter.use(authenticate);

workspaceRouter.post('/', csrfProtection, validate(createWorkspaceSchema), workspaceController.create);
workspaceRouter.get('/', validate(listWorkspacesQuerySchema, 'query'), workspaceController.list);
workspaceRouter.get('/:id', requireWorkspaceRole(['owner', 'editor']), workspaceController.getById);
workspaceRouter.patch(
  '/:id',
  csrfProtection,
  requireWorkspaceRole(['owner']),
  validate(updateWorkspaceSchema),
  workspaceController.update
);
