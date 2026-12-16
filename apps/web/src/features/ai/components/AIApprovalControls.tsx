import { AlertTriangle, Check, CheckCircle2, RefreshCw, X } from 'lucide-react';
import { Button } from '../../../components/ui';
import type { CanvasProposalPayload } from '../types/ai.types';
import styles from '../styles/AIAssistant.module.scss';

interface AIApprovalControlsProps {
  proposal: CanvasProposalPayload | null;
  isStale: boolean;
  isApplied: boolean;
  appliedMessage: string | null;
  loading: boolean;
  onApply: () => void;
  onDiscard: () => void;
  onRegenerate: () => void;
}

export function AIApprovalControls({
  proposal,
  isStale,
  isApplied,
  appliedMessage,
  loading,
  onApply,
  onDiscard,
  onRegenerate,
}: AIApprovalControlsProps) {
  return (
    <div className={styles.approvalFooter}>
      {isStale && (
        <div className={styles.staleBanner} role="status">
          <div className={styles.staleTitle}>
            <AlertTriangle size={14} strokeWidth={1.5} aria-hidden="true" />
            <span>Canvas changed since generation</span>
          </div>
          <p className={styles.staleDesc}>
            This preview was generated from an earlier canvas state. Regenerate to reflect the latest edits before applying.
          </p>
          <div>
            <Button
              variant="secondary"
              size="sm"
              disabled={loading}
              icon={<RefreshCw size={14} strokeWidth={1.5} />}
              onClick={onRegenerate}
            >
              Regenerate
            </Button>
          </div>
        </div>
      )}

      {isApplied && appliedMessage && (
        <div className={styles.appliedBanner} role="status">
          <CheckCircle2 size={14} strokeWidth={1.5} aria-hidden="true" />
          <span>{appliedMessage}</span>
        </div>
      )}

      {proposal && !isApplied && (
        <p className={styles.approvalSummary}>
          Preview only — approving inserts {proposal.nodes.length}{' '}
          {proposal.nodes.length === 1 ? 'object' : 'objects'} and {proposal.edges.length}{' '}
          {proposal.edges.length === 1 ? 'connector' : 'connectors'} in one undoable step.
        </p>
      )}

      <div className={styles.approvalButtons}>
        <Button
          variant="ghost"
          size="sm"
          icon={<X size={14} strokeWidth={1.5} />}
          onClick={onDiscard}
        >
          {isApplied ? 'Clear' : 'Discard'}
        </Button>

        {proposal && (
          <Button
            variant="primary"
            size="sm"
            disabled={isStale || isApplied || loading}
            icon={<Check size={14} strokeWidth={1.5} />}
            onClick={onApply}
          >
            {isApplied ? 'Applied to canvas' : 'Approve & apply'}
          </Button>
        )}
      </div>
    </div>
  );
}
