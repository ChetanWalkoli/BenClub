import type { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../utils/api-response.js';
import { UnauthorizedError } from '../../utils/errors.js';
import type { CommentService } from './comment.service.js';
import type {
  CreateCommentInput,
  ListCommentsQuery,
  UpdateCommentInput,
} from './comment.validation.js';

export function createCommentController(commentService: CommentService) {
  function requireUserId(req: Request): string {
    if (!req.currentUser) {
      throw new UnauthorizedError('Authentication required');
    }
    return req.currentUser.id;
  }

  return {
    list: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        requireUserId(req);
        const query = req.query as unknown as ListCommentsQuery;
        const comments = await commentService.listComments(req.params.id, query);
        sendSuccess(res, 200, { comments }, 'Comments loaded');
      } catch (err) {
        next(err);
      }
    },

    create: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const userId = requireUserId(req);
        const result = await commentService.createComment(
          req.params.id,
          userId,
          req.body as CreateCommentInput
        );
        sendSuccess(res, 201, result, 'Comment added');
      } catch (err) {
        next(err);
      }
    },

    update: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const userId = requireUserId(req);
        const updated = await commentService.updateComment(
          req.params.commentId,
          userId,
          req.body as UpdateCommentInput
        );
        sendSuccess(res, 200, { comment: updated }, 'Comment updated');
      } catch (err) {
        next(err);
      }
    },

    remove: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const userId = requireUserId(req);
        const result = await commentService.deleteComment(req.params.commentId, userId);
        sendSuccess(res, 200, result, 'Comment deleted');
      } catch (err) {
        next(err);
      }
    },
  };
}
