import { useNodeRemoteSelectors } from '../hooks/useAwareness';
import styles from './Collaboration.module.scss';

export function RemoteSelectionIndicator({ nodeId }: { nodeId: string }) {
  const selectors = useNodeRemoteSelectors(nodeId);
  if (selectors.length === 0) return null;

  const primary = selectors[0];
  const label =
    selectors.length === 1 ? primary.name : `${primary.name} +${selectors.length - 1}`;

  return (
    <div
      className={styles.remoteSelectionFrame}
      style={{ borderColor: primary.color }}
      aria-hidden="true"
      data-testid={`remote-selection-${nodeId}`}
    >
      <span
        className={styles.remoteSelectionTag}
        style={{ backgroundColor: primary.color }}
      >
        {label}
      </span>
    </div>
  );
}
