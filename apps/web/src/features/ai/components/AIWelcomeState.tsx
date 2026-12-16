import {
  FileText,
  GitBranch,
  LayoutGrid,
  ListChecks,
  Network,
} from 'lucide-react';
import { AI_OPERATIONS, type AIOperation } from '../types/ai.types';
import styles from '../styles/AIAssistant.module.scss';

interface AIWelcomeStateProps {
  nodeCount: number;
  disabled?: boolean;
  onRunSuggested: (operation: AIOperation, suggestedPrompt: string) => void;
}

function SuggestedIcon({ operation }: { operation: AIOperation }) {
  switch (operation) {
    case 'summarize':
      return <FileText size={16} strokeWidth={1.5} className={styles.suggestedIcon} aria-hidden="true" />;
    case 'roadmap':
      return <GitBranch size={16} strokeWidth={1.5} className={styles.suggestedIcon} aria-hidden="true" />;
    case 'explain-diagram':
      return <Network size={16} strokeWidth={1.5} className={styles.suggestedIcon} aria-hidden="true" />;
    case 'generate-canvas':
      return <LayoutGrid size={16} strokeWidth={1.5} className={styles.suggestedIcon} aria-hidden="true" />;
    case 'extract-tasks':
      return <ListChecks size={16} strokeWidth={1.5} className={styles.suggestedIcon} aria-hidden="true" />;
  }
}

export function AIWelcomeState({
  nodeCount,
  disabled,
  onRunSuggested,
}: AIWelcomeStateProps) {
  return (
    <div className={styles.welcome}>
      <p className={styles.welcomeIntro}>
        {nodeCount === 0
          ? 'This canvas is empty. Draft an architecture diagram from a prompt, or add sticky notes and diagram nodes to analyze them.'
          : 'Analyze the active collaborative document or draft new objects. Generated canvas additions always appear as a preview before you apply them.'}
      </p>

      <div className={styles.suggestedGroup}>
        <h3 className={styles.sectionHeading}>Suggested operations</h3>
        {AI_OPERATIONS.map((op) => {
          const blockedByEmpty = nodeCount === 0 && !op.allowsEmptyCanvas;
          return (
            <button
              key={op.id}
              type="button"
              className={styles.suggestedButton}
              disabled={disabled || blockedByEmpty}
              onClick={() => onRunSuggested(op.id, op.suggestedPrompt)}
            >
              <SuggestedIcon operation={op.id} />
              <span className={styles.suggestedText}>
                <span className={styles.suggestedLabel}>{op.label}</span>
                <span className={styles.suggestedDesc}>
                  {blockedByEmpty
                    ? 'Add at least one object to the canvas to run this analysis'
                    : op.description}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
