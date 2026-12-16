import { useState } from 'react';
import type { WorkspaceRole } from '../../../types/api';
import type { CommentThread as CommentThreadType } from '../types/comment.types';
import { CommentItem } from './CommentItem';
import { ReplyComposer } from './ReplyComposer';
import styles from '../styles/Comments.module.scss';

interface CommentThreadProps {
  thread: CommentThreadType;
  objectLabel?: string;
  currentUserId: string;
  currentUserRole: WorkspaceRole;
  submitting: boolean;
  onReply: (parentId: string, content: string) => Promise<boolean>;
  onEdit: (commentId: string, content: string) => Promise<boolean>;
  onDelete: (commentId: string) => Promise<boolean>;
}

export function CommentThread({
  thread,
  objectLabel,
  currentUserId,
  currentUserRole,
  submitting,
  onReply,
  onEdit,
  onDelete,
}: CommentThreadProps) {
  const [replyOpen, setReplyOpen] = useState(false);

  return (
    <article className={styles.threadCard} data-testid={`comment-thread-${thread.id}`}>
      {thread.objectId && (
        <div className={styles.threadMetaRow}>
          {thread.objectDeleted ? (
            <span className={styles.orphanedBadge}>Attached object removed</span>
          ) : (
            <span className={styles.objectBadge}>{objectLabel ?? thread.objectId}</span>
          )}
        </div>
      )}

      <CommentItem
        id={thread.id}
        content={thread.content}
        isDeleted={thread.isDeleted}
        author={thread.author}
        createdAt={thread.createdAt}
        edited={thread.edited}
        currentUserId={currentUserId}
        currentUserRole={currentUserRole}
        canReply={!thread.isDeleted}
        submitting={submitting}
        onReplyClick={() => setReplyOpen((prev) => !prev)}
        onEdit={onEdit}
        onDelete={onDelete}
      />

      {thread.replies.length > 0 && (
        <div className={styles.repliesList}>
          {thread.replies.map((reply) => (
            <CommentItem
              key={reply.id}
              id={reply.id}
              content={reply.content}
              author={reply.author}
              createdAt={reply.createdAt}
              edited={reply.edited}
              currentUserId={currentUserId}
              currentUserRole={currentUserRole}
              submitting={submitting}
              onEdit={onEdit}
              onDelete={onDelete}
            />
          ))}
        </div>
      )}

      {replyOpen && (
        <ReplyComposer
          submitting={submitting}
          onSubmit={(content) => onReply(thread.id, content)}
          onCancel={() => setReplyOpen(false)}
        />
      )}
    </article>
  );
}
