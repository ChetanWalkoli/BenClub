import type { ReactNode } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import { Button } from '../Button/Button';
import styles from './State.module.scss';

export function LoadingState({ label = 'Loading' }: { label?: string }) {
  return (
    <div className={styles.centered} role="status" aria-live="polite">
      <Loader2 className={styles.spinner} size={18} strokeWidth={1.5} aria-hidden="true" />
      <span className={styles.loadingText}>{label}</span>
    </div>
  );
}

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className={styles.box}>
      {icon && (
        <div className={styles.iconBox} aria-hidden="true">
          {icon}
        </div>
      )}
      <h2 className={styles.title}>{title}</h2>
      <p className={styles.description}>{description}</p>
      {action && <div className={styles.action}>{action}</div>}
    </div>
  );
}

interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
}

export function ErrorState({
  title = 'Unable to load content',
  message,
  onRetry,
}: ErrorStateProps) {
  return (
    <div className={styles.box} role="alert">
      <div className={`${styles.iconBox} ${styles.errorIcon}`} aria-hidden="true">
        <AlertCircle size={18} strokeWidth={1.5} />
      </div>
      <h2 className={styles.title}>{title}</h2>
      <p className={styles.description}>{message}</p>
      {onRetry && (
        <div className={styles.action}>
          <Button variant="secondary" size="sm" onClick={onRetry}>
            Try again
          </Button>
        </div>
      )}
    </div>
  );
}
