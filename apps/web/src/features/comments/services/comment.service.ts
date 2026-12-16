import { apiRequest } from '../../../lib/api-client';
import type {
  CommentFilterScope,
  CommentReply,
  CommentThread,
} from '../types/comment.types';

export async function listComments(
  workspaceId: string,
  params: { scope?: CommentFilterScope; objectId?: string | null } = {}
): Promise<CommentThread[]> {
  const query = new URLSearchParams();
  if (params.scope && params.scope !== 'all') {
    query.set('scope', params.scope);
  }
  if (params.objectId) {
    query.set('objectId', params.objectId);
  }
  const qs = query.toString();
  const path = `/api/workspaces/${encodeURIComponent(workspaceId)}/comments${qs ? `?${qs}` : ''}`;
  const res = await apiRequest<{ comments: CommentThread[] }>(path);
  return res.data.comments;
}

export async function createComment(
  workspaceId: string,
  payload: {
    content: string;
    objectId?: string | null;
    parentCommentId?: string | null;
  }
): Promise<CommentThread | CommentReply> {
  const res = await apiRequest<{ comment: CommentThread | CommentReply }>(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/comments`,
    {
      method: 'POST',
      body: payload,
    }
  );
  return res.data.comment;
}

export async function updateComment(
  commentId: string,
  content: string
): Promise<{ id: string; content: string; updatedAt: string; edited: boolean }> {
  const res = await apiRequest<{
    comment: { id: string; content: string; updatedAt: string; edited: boolean };
  }>(`/api/comments/${encodeURIComponent(commentId)}`, {
    method: 'PATCH',
    body: { content },
  });
  return res.data.comment;
}

export async function deleteComment(
  commentId: string
): Promise<{ id: string; preservedThread: boolean }> {
  const res = await apiRequest<{ id: string; preservedThread: boolean }>(
    `/api/comments/${encodeURIComponent(commentId)}`,
    {
      method: 'DELETE',
    }
  );
  return res.data;
}
