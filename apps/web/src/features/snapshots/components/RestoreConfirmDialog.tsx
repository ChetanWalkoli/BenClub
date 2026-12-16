import { RotateCcw } from 'lucide-react';
import { Button, Dialog } from '../../../components/ui';
import type { SnapshotSummary } from '../types/snapshot.types';
import styles from '../styles/Snapshots.module.scss';

interface RestoreConfirmDialogProps {
  snapshot: SnapshotSummary | null;
  restoring: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function RestoreConfirmDialog({
  snapshot,
  restoring,
  onCancel,
  onConfirm,
}: RestoreConfirmDialogProps) {
  return (
    <Dialog
      open={Boolean(snapshot)}
      onClose={onCancel}
      title="Restore snapshot"
      description={
        snapshot
          ? `Restore "${snapshot.name}" (${snapshot.nodeCount} objects, ${snapshot.edgeCount} connectors)`
          : undefined
      }
    >
      <div className={styles.confirmStack} data-testid="restore-confirm-dialog">
        <ul className={styles.confirmPoints}>
          <li>
            All connected collaborators will immediately receive synchronized CRDT updates bringing the shared canvas to this snapshot.
          </li>
          <li>
            A safety backup snapshot of the current board is created automatically before restoration. Historical snapshots are never deleted.
          </li>
          <li>
            Comments, workspace members, and invitations remain untouched.
          </li>
        </ul>

        <div className={styles.confirmActions}>
          <Button variant="ghost" size="sm" disabled={restoring} onClick={onCancel}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            loading={restoring}
            icon={<RotateCcw size={14} strokeWidth={1.5} />}
            onClick={onConfirm}
          >
            Confirm restore
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
