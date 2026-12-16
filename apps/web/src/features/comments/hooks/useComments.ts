import { useCallback, useEffect, useState } from 'react';
import { ApiClientError } from '../../../lib/api-client';
import * as commentService from '../services/comment.service';
import type { CommentFilterScope, CommentThread } from '../types/comment.types';

export interface UseCommentsOptions {
  workspaceId: string;
  selectedNodeId: string | null;
}

export function useComments({ workspaceId, selectedNodeId }: UseCommentsOptions) {
  const [scope, setScope] = useState<CommentFilterScope>('all');
  const [threads, setThreads] = useState<CommentThread[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const effectiveObjectId = scope === 'object' ? selectedNodeId : null;

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const next = await commentService.listComments(workspaceId, {
        scope: scope === 'object' && !selectedNodeId ? 'all' : scope,
        objectId: effectiveObjectId,
      });
      setThreads(next);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load comments');
    } finally {
      setLoading(false);
    }
  }, [effectiveObjectId, scope, selectedNodeId, workspaceId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // If user deselects the node while on the object filter, fall back cleanly to All
  useEffect(() => {
    if (scope === 'object' && !selectedNodeId) {
      setScope('all');
    }
  }, [scope, selectedNodeId]);

  const addComment = useCallback(
    async (content: string, objectId?: string | null) => {
      setSubmitting(true);
      setError(null);
      try {
        await commentService.createComment(workspaceId, {
          content,
          objectId: objectId ?? null,
        });
        await refresh();
        return true;
      } catch (err) {
        setError(err instanceof ApiClientError ? err.message : 'Unable to post comment');
        return false;
      } finally {
        setSubmitting(false);
      }
    },
    [refresh, workspaceId]
  );

  const addReply = useCallback(
    async (parentCommentId: string, content: string) => {
      setSubmitting(true);
      setError(null);
      try {
        await commentService.createComment(workspaceId, {
          content,
          parentCommentId,
        });
        await refresh();
        return true;
      } catch (err) {
        setError(err instanceof ApiClientError ? err.message : 'Unable to post reply');
        return false;
      } finally {
        setSubmitting(false);
      }
    },
    [refresh, workspaceId]
  );

  const editComment = useCallback(
    async (commentId: string, content: string) => {
      setSubmitting(true);
      setError(null);
      try {
        await commentService.updateComment(commentId, content);
        await refresh();
        return true;
      } catch (err) {
        setError(err instanceof ApiClientError ? err.message : 'Unable to update comment');
        return false;
      } finally {
        setSubmitting(false);
      }
    },
    [refresh]
  );

  const removeComment = useCallback(
    async (commentId: string) => {
      setSubmitting(true);
      setError(null);
      try {
        await commentService.deleteComment(commentId);
        await refresh();
        return true;
      } catch (err) {
        setError(err instanceof ApiClientError ? err.message : 'Unable to delete comment');
        return false;
      } finally {
        setSubmitting(false);
      }
    },
    [refresh]
  );

  return {
    scope,
    setScope,
    threads,
    loading,
    submitting,
    error,
    refresh,
    addComment,
    addReply,
    editComment,
    removeComment,
  };
}
