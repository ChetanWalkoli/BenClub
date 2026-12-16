import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { requireWorkspaceRole } from '../../middleware/authorize.js';
import { csrfProtection } from '../../middleware/csrf.js';
import { validate } from '../../middleware/validate.js';
import type { CanvasContextService } from '../ai/canvas-context.service.js';
import { createCommentController } from './comment.controller.js';
import { CommentService } from './comment.service.js';
import {
  createCommentSchema,
  listCommentsQuerySchema,
  updateCommentSchema,
} from './comment.validation.js';

export function createCommentRouters(contextService: CanvasContextService): {
  workspaceCommentsRouter: Router;
  commentsRouter: Router;
} {
  const service = new CommentService(contextService);
  const controller = createCommentController(service);

  const workspaceCommentsRouter = Router();
  workspaceCommentsRouter.use(authenticate);

  workspaceCommentsRouter.get(
    '/:id/comments',
    requireWorkspaceRole(['owner', 'editor']),
    validate(listCommentsQuerySchema, 'query'),
    controller.list
  );

  workspaceCommentsRouter.post(
    '/:id/comments',
    csrfProtection,
    requireWorkspaceRole(['owner', 'editor']),
    validate(createCommentSchema),
    controller.create
  );

  const commentsRouter = Router();
  commentsRouter.use(authenticate);

  commentsRouter.patch(
    '/:commentId',
    csrfProtection,
    validate(updateCommentSchema),
    controller.update
  );

  commentsRouter.delete('/:commentId', csrfProtection, controller.remove);

  return { workspaceCommentsRouter, commentsRouter };
}
