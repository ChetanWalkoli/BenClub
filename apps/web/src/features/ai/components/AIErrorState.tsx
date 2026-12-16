import { AlertCircle, RotateCcw } from 'lucide-react';
import { Button } from '../../../components/ui';
import type { AIErrorInfo } from '../hooks/useAIAssistant';
import styles from '../styles/AIAssistant.module.scss';

interface AIErrorStateProps {
  error: AIErrorInfo;
  onRetry: () => void;
  onDismiss: () => void;
}

function getErrorHeading(code?: string): string {
  switch (code) {
    case 'AI_NOT_CONFIGURED':
    case 'AI_DISABLED':
      return 'AI assistant unavailable';
    case 'AI_EMPTY_CANVAS':
      return 'Canvas has no objects yet';
    case 'AI_CONTEXT_TOO_LARGE':
      return 'Canvas exceeds context limit';
    case 'AI_RATE_LIMITED':
    case 'AI_QUOTA_EXCEEDED':
      return 'Request limit reached';
    case 'AI_TIMEOUT':
      return 'Request timed out';
    case 'AI_INVALID_OUTPUT':
      return 'Response failed validation';
    default:
      return 'Generation failed';
  }
}

export function AIErrorState({ error, onRetry, onDismiss }: AIErrorStateProps) {
  const canRetry =
    error.code !== 'AI_NOT_CONFIGURED' &&
    error.code !== 'AI_DISABLED' &&
    error.code !== 'AI_EMPTY_CANVAS';

  return (
    <div className={styles.errorBox} role="alert">
      <div className={styles.errorHeader}>
        <AlertCircle size={15} strokeWidth={1.5} aria-hidden="true" />
        <span>{getErrorHeading(error.code)}</span>
      </div>
      <p className={styles.errorMessage}>{error.message}</p>
      <div className={styles.errorActions}>
        {canRetry && (
          <Button
            variant="secondary"
            size="sm"
            icon={<RotateCcw size={14} strokeWidth={1.5} />}
            onClick={onRetry}
          >
            Retry
          </Button>
        )}
        <Button variant="ghost" size="sm" onClick={onDismiss}>
          Dismiss
        </Button>
      </div>
    </div>
  );
}
