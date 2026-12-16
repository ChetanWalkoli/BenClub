import { useState, type FormEvent } from 'react';
import { Send } from 'lucide-react';
import { Button } from '../../../components/ui';
import styles from '../styles/Comments.module.scss';

interface CommentComposerProps {
  targetLabel: string;
  submitting: boolean;
  onSubmit: (content: string) => Promise<boolean>;
}

export function CommentComposer({
  targetLabel,
  submitting,
  onSubmit,
}: CommentComposerProps) {
  const [content, setContent] = useState('');

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = content.trim();
    if (!trimmed) return;
    const ok = await onSubmit(trimmed);
    if (ok) {
      setContent('');
    }
  };

  return (
    <form className={styles.composerFooter} onSubmit={handleSubmit}>
      <div className={styles.composerContext}>
        <span>Posting to: {targetLabel}</span>
        <span className={styles.timestamp}>{content.length}/2000</span>
      </div>

      <textarea
        className={styles.textarea}
        value={content}
        maxLength={2000}
        disabled={submitting}
        placeholder="Add a comment"
        aria-label="New comment"
        onChange={(e) => setContent(e.target.value)}
      />

      <div className={styles.formButtons}>
        <Button
          type="submit"
          variant="primary"
          size="sm"
          disabled={submitting || content.trim().length === 0}
          loading={submitting}
          icon={<Send size={13} strokeWidth={1.5} />}
        >
          Post comment
        </Button>
      </div>
    </form>
  );
}
