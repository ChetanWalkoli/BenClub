import { X } from 'lucide-react';
import { Button } from '../../../components/ui';
import type { CanvasSnapshot } from '../../canvas/types/canvas.types';
import styles from './Collaboration.module.scss';

interface DraftMigrationBannerProps {
  draft: CanvasSnapshot;
  onImport: () => void;
  onDismiss: () => void;
}

export function DraftMigrationBanner({
  draft,
  onImport,
  onDismiss,
}: DraftMigrationBannerProps) {
  const itemCount = draft.nodes.length + draft.edges.length;

  return (
    <div className={styles.draftBanner} role="region" aria-label="Local draft import">
      <span className={styles.draftText}>
        Local draft found ({itemCount} {itemCount === 1 ? 'item' : 'items'})
      </span>
      <div className={styles.draftActions}>
        <Button variant="primary" size="sm" onClick={onImport}>
          Import to board
        </Button>
        <button
          type="button"
          className={styles.draftDismiss}
          onClick={onDismiss}
          aria-label="Dismiss local draft"
          title="Dismiss local draft"
        >
          <X size={14} strokeWidth={1.5} />
        </button>
      </div>
    </div>
  );
}
