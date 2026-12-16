import { useState, type FormEvent } from 'react';
import { Button } from '../../../components/ui';
import styles from '../styles/Comments.module.scss';

interface ReplyComposerProps {
  submitting: boolean;
  onSubmit: (content: string) => Promise<boolean>;
  onCancel: () => void;
}

export function ReplyComposer({ submitting, onSubmit, onCancel }: ReplyComposerProps) {
  const [content, setContent] = useState('');

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = content.trim();
    if (!trimmed) return;
    const ok = await onSubmit(trimmed);
    if (ok) {
      setContent('');
      onCancel();
    }
  };

  return (
    <form className={styles.inlineForm} onSubmit={handleSubmit}>
      <textarea
        className={styles.textarea}
        value={content}
        maxLength={2000}
        placeholder="Write a reply"
        aria-label="Reply text"
        onChange={(e) => setContent(e.target.value)}
      />
      <div className={styles.formButtons}>
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          type="submit"
          variant="primary"
          size="sm"
          disabled={submitting || content.trim().length === 0}
        >
          Post reply
        </Button>
      </div>
    </form>
  );
}
