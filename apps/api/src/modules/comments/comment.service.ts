import mongoose from 'mongoose';
import { Comment, type IComment } from '../../models/comment.model.js';
import { User } from '../../models/user.model.js';
import { WorkspaceMember } from '../../models/workspace-member.model.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../utils/errors.js';
import type { CanvasContextService } from '../ai/canvas-context.service.js';
import type {
  CreateCommentInput,
  ListCommentsQuery,
  UpdateCommentInput,
} from './comment.validation.js';

export interface CommentAuthorInfo {
  id: string;
  name: string;
}

export interface CommentReplyDTO {
  id: string;
  workspaceId: string;
  objectId: string | null;
  parentCommentId: string;
  content: string;
  author: CommentAuthorInfo;
  createdAt: string;
  updatedAt: string;
  edited: boolean;
}

export interface CommentThreadDTO {
  id: string;
  workspaceId: string;
  objectId: string | null;
  objectDeleted: boolean;
  content: string;
  isDeleted: boolean;
  author: CommentAuthorInfo;
  createdAt: string;
  updatedAt: string;
  edited: boolean;
  replies: CommentReplyDTO[];
}

export class CommentService {
  private readonly contextService: CanvasContextService;

  constructor(contextService: CanvasContextService) {
    this.contextService = contextService;
  }

  public async listComments(
    workspaceId: string,
    query: ListCommentsQuery
  ): Promise<CommentThreadDTO[]> {
    const workspaceObjectId = new mongoose.Types.ObjectId(workspaceId);

    const [canvasCtx, rawComments] = await Promise.all([
      this.contextService.extractContext(workspaceId, { allowEmpty: true }),
      Comment.find({ workspaceId: workspaceObjectId }).sort({ createdAt: 1 }).lean(),
    ]);

    const activeNodeIds = new Set(canvasCtx.nodes.map((n) => n.id));
    const userIds = Array.from(new Set(rawComments.map((c) => c.userId.toString()))).map(
      (id) => new mongoose.Types.ObjectId(id)
    );
    const users = await User.find({ _id: { $in: userIds } })
      .select('name')
      .lean();
    const userMap = new Map(users.map((u) => [u._id.toString(), u.name]));

    const repliesByParent = new Map<string, CommentReplyDTO[]>();
    for (const c of rawComments) {
      if (!c.parentCommentId || c.deletedAt) continue;
      const parentId = c.parentCommentId.toString();
      const bucket = repliesByParent.get(parentId) ?? [];
      bucket.push({
        id: c._id.toString(),
        workspaceId: c.workspaceId.toString(),
        objectId: c.objectId,
        parentCommentId: parentId,
        content: c.content,
        author: {
          id: c.userId.toString(),
          name: userMap.get(c.userId.toString()) ?? 'Former member',
        },
        createdAt: c.createdAt.toISOString(),
        updatedAt: c.updatedAt.toISOString(),
        edited: c.updatedAt.getTime() - c.createdAt.getTime() > 1000,
      });
      repliesByParent.set(parentId, bucket);
    }

    const threads: CommentThreadDTO[] = [];
    for (const c of rawComments) {
      if (c.parentCommentId) continue;

      const replies = repliesByParent.get(c._id.toString()) ?? [];
      const isDeleted = Boolean(c.deletedAt);

      // Hide soft-deleted top-level comments that have no remaining active replies
      if (isDeleted && replies.length === 0) {
        continue;
      }

      if (query.scope === 'workspace' && c.objectId !== null) {
        continue;
      }
      if (query.scope === 'object' && query.objectId && c.objectId !== query.objectId) {
        continue;
      }
      if (query.scope === 'all' && query.objectId && c.objectId !== query.objectId) {
        continue;
      }

      threads.push({
        id: c._id.toString(),
        workspaceId: c.workspaceId.toString(),
        objectId: c.objectId,
        objectDeleted: Boolean(c.objectId && !activeNodeIds.has(c.objectId)),
        content: isDeleted ? '' : c.content,
        isDeleted,
        author: {
          id: c.userId.toString(),
          name: userMap.get(c.userId.toString()) ?? 'Former member',
        },
        createdAt: c.createdAt.toISOString(),
        updatedAt: c.updatedAt.toISOString(),
        edited: !isDeleted && c.updatedAt.getTime() - c.createdAt.getTime() > 1000,
        replies,
      });
    }

    return threads;
  }

  public async createComment(
    workspaceId: string,
    userId: string,
    input: CreateCommentInput
  ): Promise<{ comment: CommentThreadDTO | CommentReplyDTO }> {
    const workspaceObjectId = new mongoose.Types.ObjectId(workspaceId);
    const userObjectId = new mongoose.Types.ObjectId(userId);

    let resolvedObjectId: string | null = input.objectId ?? null;
    let resolvedParentId: mongoose.Types.ObjectId | null = null;

    if (input.parentCommentId) {
      if (!mongoose.Types.ObjectId.isValid(input.parentCommentId)) {
        throw new BadRequestError('Invalid parent comment identifier');
      }

      const parent = await Comment.findOne({
        _id: input.parentCommentId,
        workspaceId: workspaceObjectId,
      }).lean();

      if (!parent) {
        throw new NotFoundError('Parent comment not found in this workspace');
      }
      if (parent.deletedAt) {
        throw new BadRequestError('Cannot reply to a deleted comment');
      }
      // Enforce single-level MVP reply depth
      if (parent.parentCommentId !== null) {
        throw new BadRequestError('Replies can only be nested one level deep');
      }
      if (resolvedObjectId && parent.objectId !== resolvedObjectId) {
        throw new BadRequestError('Reply object reference must match the parent thread');
      }

      resolvedParentId = parent._id;
      resolvedObjectId = parent.objectId;
    } else if (resolvedObjectId) {
      // Authoritatively validate that the referenced canvas object exists in this workspace
      const canvasCtx = await this.contextService.extractContext(workspaceId, { allowEmpty: true });
      const exists = canvasCtx.nodes.some((n) => n.id === resolvedObjectId);
      if (!exists) {
        throw new BadRequestError('Referenced canvas object does not exist in this workspace');
      }
    }

    const [created, author] = await Promise.all([
      Comment.create({
        workspaceId: workspaceObjectId,
        objectId: resolvedObjectId,
        userId: userObjectId,
        content: input.content,
        parentCommentId: resolvedParentId,
        deletedAt: null,
      }),
      User.findById(userObjectId).select('name').lean(),
    ]);

    const authorInfo: CommentAuthorInfo = {
      id: userId,
      name: author?.name ?? 'Member',
    };

    if (resolvedParentId) {
      return {
        comment: {
          id: created._id.toString(),
          workspaceId,
          objectId: created.objectId,
          parentCommentId: resolvedParentId.toString(),
          content: created.content,
          author: authorInfo,
          createdAt: created.createdAt.toISOString(),
          updatedAt: created.updatedAt.toISOString(),
          edited: false,
        },
      };
    }

    return {
      comment: {
        id: created._id.toString(),
        workspaceId,
        objectId: created.objectId,
        objectDeleted: false,
        content: created.content,
        isDeleted: false,
        author: authorInfo,
        createdAt: created.createdAt.toISOString(),
        updatedAt: created.updatedAt.toISOString(),
        edited: false,
        replies: [],
      },
    };
  }

  public async updateComment(
    commentId: string,
    userId: string,
    input: UpdateCommentInput
  ): Promise<{ id: string; content: string; updatedAt: string; edited: boolean }> {
    const comment = await this.loadCommentWithMembershipCheck(commentId, userId);

    if (comment.deletedAt) {
      throw new BadRequestError('Deleted comments cannot be edited');
    }

    // Strict author-only editing
    if (comment.userId.toString() !== userId) {
      throw new ForbiddenError('You can only edit your own comments');
    }

    comment.content = input.content;
    await comment.save();

    return {
      id: comment._id.toString(),
      content: comment.content,
      updatedAt: comment.updatedAt.toISOString(),
      edited: true,
    };
  }

  public async deleteComment(
    commentId: string,
    userId: string
  ): Promise<{ id: string; preservedThread: boolean }> {
    const { comment, role } = await this.loadCommentWithRoleCheck(commentId, userId);

    if (comment.deletedAt) {
      return { id: comment._id.toString(), preservedThread: false };
    }

    const isAuthor = comment.userId.toString() === userId;
    const isOwnerModeration = role === 'owner';

    if (!isAuthor && !isOwnerModeration) {
      throw new ForbiddenError('You do not have permission to delete this comment');
    }

    const hasReplies =
      comment.parentCommentId === null
        ? Boolean(
            await Comment.exists({
              parentCommentId: comment._id,
              deletedAt: null,
            })
          )
        : false;

    // Soft-delete to preserve thread structure and auditability
    comment.deletedAt = new Date();
    comment.content = '';
    await comment.save();

    return {
      id: comment._id.toString(),
      preservedThread: hasReplies,
    };
  }

  private async loadCommentWithMembershipCheck(
    commentId: string,
    userId: string
  ): Promise<IComment> {
    const { comment } = await this.loadCommentWithRoleCheck(commentId, userId);
    return comment;
  }

  private async loadCommentWithRoleCheck(
    commentId: string,
    userId: string
  ): Promise<{ comment: IComment; role: 'owner' | 'editor' }> {
    if (!mongoose.Types.ObjectId.isValid(commentId)) {
      throw new BadRequestError('Invalid comment identifier');
    }

    const comment = await Comment.findById(commentId);
    if (!comment) {
      throw new NotFoundError('Comment not found');
    }

    const membership = await WorkspaceMember.findOne({
      workspaceId: comment.workspaceId,
      userId,
    }).lean();

    if (!membership) {
      throw new ForbiddenError('You do not have access to this workspace');
    }

    return { comment, role: membership.role };
  }
}
