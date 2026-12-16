import {
  FileText,
  GitBranch,
  LayoutGrid,
  ListChecks,
  Network,
} from 'lucide-react';
import { AI_OPERATIONS, type AIOperation } from '../types/ai.types';
import styles from '../styles/AIAssistant.module.scss';

interface AIOperationSelectorProps {
  selected: AIOperation;
  disabled?: boolean;
  onSelect: (operation: AIOperation) => void;
}

function OperationIcon({ operation }: { operation: AIOperation }) {
  switch (operation) {
    case 'summarize':
      return <FileText size={14} strokeWidth={1.5} aria-hidden="true" />;
    case 'roadmap':
      return <GitBranch size={14} strokeWidth={1.5} aria-hidden="true" />;
    case 'explain-diagram':
      return <Network size={14} strokeWidth={1.5} aria-hidden="true" />;
    case 'generate-canvas':
      return <LayoutGrid size={14} strokeWidth={1.5} aria-hidden="true" />;
    case 'extract-tasks':
      return <ListChecks size={14} strokeWidth={1.5} aria-hidden="true" />;
  }
}

export function AIOperationSelector({
  selected,
  disabled,
  onSelect,
}: AIOperationSelectorProps) {
  return (
    <div className={styles.operationList} role="tablist" aria-label="AI operations">
      {AI_OPERATIONS.map((item) => {
        const isActive = item.id === selected;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            disabled={disabled}
            className={`${styles.operationTab} ${isActive ? styles.operationTabActive : ''}`}
            onClick={() => onSelect(item.id)}
          >
            <OperationIcon operation={item.id} />
            <span>{item.shortLabel}</span>
          </button>
        );
      })}
    </div>
  );
}
