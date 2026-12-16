import { Cpu, X } from 'lucide-react';
import type { CanvasStateAdapter } from '../../canvas/adapters/CanvasStateAdapter';
import { useAIAssistant } from '../hooks/useAIAssistant';
import styles from '../styles/AIAssistant.module.scss';
import { AIApprovalControls } from './AIApprovalControls';
import { AIErrorState } from './AIErrorState';
import { AILoadingState } from './AILoadingState';
import { AIOperationSelector } from './AIOperationSelector';
import { AIPromptInput } from './AIPromptInput';
import { AIResponseCard } from './AIResponseCard';
import { AIWelcomeState } from './AIWelcomeState';

export interface AIAssistantPanelProps {
  workspaceId: string;
  currentUserId: string;
  adapter: CanvasStateAdapter | null;
  onClose: () => void;
}

export function AIAssistantPanel({
  workspaceId,
  currentUserId,
  adapter,
  onClose,
}: AIAssistantPanelProps) {
  const ai = useAIAssistant({
    workspaceId,
    currentUserId,
    adapter,
  });

  return (
    <aside
      className={styles.panel}
      aria-label="Canvas AI Assistant"
      data-testid="ai-assistant-panel"
    >
      <header className={styles.header}>
        <div className={styles.headerTitleGroup}>
          <Cpu size={16} strokeWidth={1.5} className={styles.headerIcon} aria-hidden="true" />
          <h2 className={styles.headerTitle}>Canvas Assistant</h2>
          <span className={styles.headerCount}>
            {ai.nodeCount} {ai.nodeCount === 1 ? 'object' : 'objects'}
          </span>
        </div>
        <button
          type="button"
          className={styles.closeButton}
          aria-label="Close assistant"
          onClick={onClose}
        >
          <X size={16} strokeWidth={1.5} />
        </button>
      </header>

      <div className={styles.controlsArea}>
        <AIOperationSelector
          selected={ai.operation}
          disabled={ai.loading}
          onSelect={ai.selectOperation}
        />

        <AIPromptInput
          operation={ai.activeOperationDef}
          prompt={ai.prompt}
          loading={ai.loading}
          onChange={ai.setPrompt}
          onSubmit={() => void ai.submit()}
        />
      </div>

      <div className={styles.body}>
        {ai.loading && <AILoadingState operation={ai.activeOperationDef} />}

        {!ai.loading && ai.error && (
          <AIErrorState
            error={ai.error}
            onRetry={ai.retry}
            onDismiss={ai.discardResult}
          />
        )}

        {!ai.loading && ai.result && <AIResponseCard result={ai.result} />}

        {!ai.loading && !ai.result && !ai.error && (
          <AIWelcomeState
            nodeCount={ai.nodeCount}
            disabled={ai.loading}
            onRunSuggested={ai.runSuggestedPrompt}
          />
        )}
      </div>

      {!ai.loading && ai.result && (
        <AIApprovalControls
          proposal={ai.proposal}
          isStale={ai.isStale}
          isApplied={ai.isApplied}
          appliedMessage={ai.appliedMessage}
          loading={ai.loading}
          onApply={ai.applyProposal}
          onDiscard={ai.discardResult}
          onRegenerate={ai.retry}
        />
      )}
    </aside>
  );
}
