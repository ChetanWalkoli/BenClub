import type { FormEvent, KeyboardEvent } from 'react';
import { ArrowUp } from 'lucide-react';
import { Button } from '../../../components/ui';
import type { AIOperationDefinition } from '../types/ai.types';
import styles from '../styles/AIAssistant.module.scss';

interface AIPromptInputProps {
  operation: AIOperationDefinition;
  prompt: string;
  loading: boolean;
  maxLength?: number;
  onChange: (value: string) => void;
  onSubmit: () => void;
}

export function AIPromptInput({
  operation,
  prompt,
  loading,
  maxLength = 4000,
  onChange,
  onSubmit,
}: AIPromptInputProps) {
  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      onSubmit();
    }
  };

  const submitDisabled =
    loading || (operation.requiresPrompt && prompt.trim().length < 3);

  return (
    <form className={styles.promptForm} onSubmit={handleSubmit}>
      <div className={styles.promptLabelRow}>
        <label htmlFor="benclub-ai-prompt" className={styles.promptLabel}>
          {operation.requiresPrompt ? 'Describe what to draft' : 'Optional focus'}
        </label>
        <span className={styles.charCount}>
          {prompt.length}/{maxLength}
        </span>
      </div>

      <textarea
        id="benclub-ai-prompt"
        className={styles.promptTextarea}
        value={prompt}
        maxLength={maxLength}
        disabled={loading}
        placeholder={operation.suggestedPrompt}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
      />

      <div className={styles.promptFooter}>
        <p className={styles.privacyNote}>
          Canvas content is sent to Gemini only when you run an operation.
        </p>
        <Button
          type="submit"
          variant="primary"
          size="sm"
          disabled={submitDisabled}
          loading={loading}
          icon={<ArrowUp size={14} strokeWidth={1.5} />}
        >
          {loading ? 'Generating' : 'Generate'}
        </Button>
      </div>
    </form>
  );
}
