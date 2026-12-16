import { useMemo } from 'react';
import { MessageSquare, X } from 'lucide-react';
import { LoadingState } from '../../../components/ui';
import type { WorkspaceRole } from '../../../types/api';
import type { CanvasNode, DiagramNodeData, ShapeNodeData, StickyNodeData, TextNodeData } from '../../canvas/types/canvas.types';
import { useComments } from '../hooks/useComments';
import styles from '../styles/Comments.module.scss';
import { CommentComposer } from './CommentComposer';
import { CommentThread } from './CommentThread';

export interface CommentPanelProps {
  workspaceId: string;
  currentUserId: string;
  currentUserRole: WorkspaceRole;
  selectedNodeId: string | null;
  canvasNodes: CanvasNode[];
  onClose: () => void;
}

function getNodeLabel(node: CanvasNode): string {
  switch (node.type) {
    case 'sticky':
      return `Sticky: ${(node.data as StickyNodeData).content.slice(0, 28) || 'Note'}`;
    case 'text':
      return `Text: ${(node.data as TextNodeData).content.slice(0, 28) || 'Block'}`;
    case 'diagram':
      return `Diagram: ${(node.data as DiagramNodeData).title.slice(0, 28) || 'Node'}`;
    case 'shape':
      return `Shape: ${(node.data as ShapeNodeData).label.slice(0, 28) || (node.data as ShapeNodeData).shapeKind}`;
  }
}

export function CommentPanel({
  workspaceId,
  currentUserId,
  currentUserRole,
  selectedNodeId,
  canvasNodes,
  onClose,
}: CommentPanelProps) {
  const comments = useComments({ workspaceId, selectedNodeId });

  const nodeLabels = useMemo(() => {
    const map = new Map<string, string>();
    for (const node of canvasNodes) {
      map.set(node.id, getNodeLabel(node));
    }
    return map;
  }, [canvasNodes]);

  const selectedLabel = selectedNodeId
    ? (nodeLabels.get(selectedNodeId) ?? selectedNodeId)
    : null;

  const postObjectId = comments.scope === 'object' ? selectedNodeId : null;
  const targetLabel = postObjectId
    ? (nodeLabels.get(postObjectId) ?? postObjectId)
    : 'Workspace discussion';

  const totalCount = comments.threads.reduce((sum, t) => sum + 1 + t.replies.length, 0);

  return (
    <aside
      className={styles.panel}
      aria-label="Workspace comments"
      data-testid="comment-panel"
    >
      <header className={styles.header}>
        <div className={styles.headerTitleGroup}>
          <MessageSquare size={16} strokeWidth={1.5} className={styles.headerIcon} aria-hidden="true" />
          <h2 className={styles.headerTitle}>Comments</h2>
          <span className={styles.countPill}>{totalCount}</span>
        </div>
        <button
          type="button"
          className={styles.closeButton}
          aria-label="Close comments"
          onClick={onClose}
        >
          <X size={16} strokeWidth={1.5} />
        </button>
      </header>

      <div className={styles.filterBar} role="tablist" aria-label="Filter comments">
        <button
          type="button"
          role="tab"
          aria-selected={comments.scope === 'all'}
          className={`${styles.filterTab} ${comments.scope === 'all' ? styles.filterTabActive : ''}`}
          onClick={() => comments.setScope('all')}
        >
          All
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={comments.scope === 'workspace'}
          className={`${styles.filterTab} ${comments.scope === 'workspace' ? styles.filterTabActive : ''}`}
          onClick={() => comments.setScope('workspace')}
        >
          Workspace
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={comments.scope === 'object'}
          disabled={!selectedNodeId}
          className={`${styles.filterTab} ${comments.scope === 'object' ? styles.filterTabActive : ''}`}
          onClick={() => comments.setScope('object')}
          title={selectedLabel ?? 'Select a canvas object to filter its discussions'}
        >
          Selected object
        </button>
      </div>

      <div className={styles.body}>
        {comments.error && (
          <div className={styles.errorBanner} role="alert">
            <span>{comments.error}</span>
          </div>
        )}

        {comments.loading ? (
          <LoadingState label="Loading comments" />
        ) : comments.threads.length === 0 ? (
          <div className={styles.emptyState}>
            <p className={styles.emptyTitle}>No discussions yet</p>
            <p className={styles.emptyDesc}>
              {comments.scope === 'object'
                ? 'Start a thread attached to this canvas object.'
                : 'Post a workspace comment or select any canvas object to discuss it in context.'}
            </p>
          </div>
        ) : (
          comments.threads.map((thread) => (
            <CommentThread
              key={thread.id}
              thread={thread}
              objectLabel={thread.objectId ? nodeLabels.get(thread.objectId) : undefined}
              currentUserId={currentUserId}
              currentUserRole={currentUserRole}
              submitting={comments.submitting}
              onReply={comments.addReply}
              onEdit={comments.editComment}
              onDelete={comments.removeComment}
            />
          ))
        )}
      </div>

      <CommentComposer
        targetLabel={targetLabel}
        submitting={comments.submitting}
        onSubmit={(content) => comments.addComment(content, postObjectId)}
      />
    </aside>
  );
}
