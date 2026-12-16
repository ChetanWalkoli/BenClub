import { Loader2 } from 'lucide-react';
import type { AIOperationDefinition } from '../types/ai.types';
import styles from '../styles/AIAssistant.module.scss';

interface AILoadingStateProps {
  operation: AIOperationDefinition;
}

export function AILoadingState({ operation }: AILoadingStateProps) {
  return (
    <div className={styles.loadingBox} role="status" aria-live="polite">
      <div className={styles.loadingRow}>
        <Loader2 size={16} strokeWidth={1.5} className={styles.spinner} aria-hidden="true" />
        <span>Running {operation.shortLabel.toLowerCase()}</span>
      </div>
      <p className={styles.loadingDetail}>
        Reading the shared canvas snapshot and validating structured output from Gemini. Nothing on the board will change until you approve it.
      </p>
    </div>
  );
}
