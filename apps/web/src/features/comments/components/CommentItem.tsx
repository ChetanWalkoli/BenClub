import { useState, type FormEvent } from 'react';
import { Pencil, Reply, Trash2 } from 'lucide-react';
import { Avatar, Button } from '../../../components/ui';
import { formatRelativeTime } from '../../../lib/format';
import type { WorkspaceRole } from '../../../types/api';
import type { CommentAuthor } from '../types/comment.types';
import styles from '../styles/Comments.module.scss';

interface CommentItemProps {
  id: string;
  content: string;
  isDeleted?: boolean;
  author: CommentAuthor;
  createdAt: string;
  edited: boolean;
  currentUserId: string;
  currentUserRole: WorkspaceRole;
  canReply?: boolean;
  submitting?: boolean;
  onReplyClick?: () => void;
  onEdit: (commentId: string, nextContent: string) => Promise<boolean>;
  onDelete: (commentId: string) => Promise<boolean>;
}

export function CommentItem({
  id,
  content,
  isDeleted = false,
  author,
  createdAt,
  edited,
  currentUserId,
  currentUserRole,
  canReply = false,
  submitting = false,
  onReplyClick,
  onEdit,
  onDelete,
}: CommentItemProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(content);

  const isAuthor = author.id === currentUserId;
  const canEdit = !isDeleted && isAuthor;
  const canDelete = !isDeleted && (isAuthor || currentUserRole === 'owner');

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    const ok = await onEdit(id, trimmed);
    if (ok) {
      setEditing(false);
    }
  };

  return (
    <div className={styles.commentItem} data-testid={`comment-item-${id}`}>
      <div className={styles.commentHeader}>
        <div className={styles.authorRow}>
          <Avatar name={author.name} size="sm" />
          <span className={styles.authorName}>{author.name}</span>
        </div>
        <span className={styles.timestamp}>
          {formatRelativeTime(createdAt)}
          {edited ? ' · edited' : ''}
        </span>
      </div>

      {isDeleted ? (
        <p className={styles.deletedBody}>Comment removed</p>
      ) : editing ? (
        <form className={styles.inlineForm} onSubmit={handleSave}>
          <textarea
            className={styles.textarea}
            value={draft}
            maxLength={2000}
            aria-label="Edit comment"
            onChange={(e) => setDraft(e.target.value)}
          />
          <div className={styles.formButtons}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setDraft(content);
                setEditing(false);
              }}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={submitting || draft.trim().length === 0}
            >
              Save
            </Button>
          </div>
        </form>
      ) : (
        <p className={styles.commentBody}>{content}</p>
      )}

      {!editing && (canReply || canEdit || canDelete) && (
        <div className={styles.itemActions}>
          {canReply && !isDeleted && (
            <button
              type="button"
              className={styles.actionLink}
              onClick={onReplyClick}
            >
              <Reply size={13} strokeWidth={1.5} aria-hidden="true" />
              <span>Reply</span>
            </button>
          )}
          {canEdit && (
            <button
              type="button"
              className={styles.actionLink}
              onClick={() => {
                setDraft(content);
                setEditing(true);
              }}
            >
              <Pencil size={13} strokeWidth={1.5} aria-hidden="true" />
              <span>Edit</span>
            </button>
          )}
          {canDelete && (
            <button
              type="button"
              className={`${styles.actionLink} ${styles.actionDanger}`}
              disabled={submitting}
              onClick={() => void onDelete(id)}
            >
              <Trash2 size={13} strokeWidth={1.5} aria-hidden="true" />
              <span>Delete</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
