import { useState, type FormEvent } from 'react';
import { CheckCircle2, History, RefreshCw, RotateCcw, Save, X } from 'lucide-react';
import { Button, LoadingState } from '../../../components/ui';
import { formatRelativeTime } from '../../../lib/format';
import type { WorkspaceRole } from '../../../types/api';
import { useSnapshots } from '../hooks/useSnapshots';
import type { SnapshotSummary } from '../types/snapshot.types';
import styles from '../styles/Snapshots.module.scss';
import { RestoreConfirmDialog } from './RestoreConfirmDialog';

export interface VersionHistoryPanelProps {
  workspaceId: string;
  currentUserRole: WorkspaceRole;
  currentCanvasRevision: string;
  onClose: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export function VersionHistoryPanel({
  workspaceId,
  currentUserRole,
  currentCanvasRevision,
  onClose,
}: VersionHistoryPanelProps) {
  const isOwner = currentUserRole === 'owner';
  const history = useSnapshots(workspaceId);

  const [name, setName] = useState('');
  const [confirmTarget, setConfirmTarget] = useState<SnapshotSummary | null>(null);

  const activeRevision = currentCanvasRevision || history.currentRevision;

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    const ok = await history.createSnapshot(trimmed);
    if (ok) {
      setName('');
    }
  };

  const handleConfirmRestore = async () => {
    if (!confirmTarget) return;
    const ok = await history.restoreSnapshot(confirmTarget.id, history.currentRevision || undefined);
    if (ok) {
      setConfirmTarget(null);
      history.setSelectedDetail(null);
    } else {
      setConfirmTarget(null);
    }
  };

  return (
    <>
      <aside
        className={styles.panel}
        aria-label="Version history"
        data-testid="version-history-panel"
      >
        <header className={styles.header}>
          <div className={styles.headerTitleGroup}>
            <History size={16} strokeWidth={1.5} className={styles.headerIcon} aria-hidden="true" />
            <h2 className={styles.headerTitle}>Version history</h2>
            <span className={styles.countPill}>{history.snapshots.length}</span>
          </div>
          <button
            type="button"
            className={styles.closeButton}
            aria-label="Close version history"
            onClick={onClose}
          >
            <X size={16} strokeWidth={1.5} />
          </button>
        </header>

        <form className={styles.createForm} onSubmit={handleCreate}>
          <label htmlFor="benclub-snapshot-name" className={styles.createLabel}>
            Save named snapshot
          </label>
          <div className={styles.createRow}>
            <input
              id="benclub-snapshot-name"
              type="text"
              className={styles.nameInput}
              maxLength={120}
              value={name}
              disabled={history.saving}
              placeholder="e.g. Before sprint review"
              onChange={(e) => setName(e.target.value)}
            />
            <Button
              type="submit"
              variant="primary"
              size="sm"
              loading={history.saving}
              disabled={history.saving || name.trim().length === 0}
              icon={<Save size={14} strokeWidth={1.5} />}
            >
              Save
            </Button>
          </div>
        </form>

        <div className={styles.body}>
          {history.statusMessage && (
            <div className={styles.statusBanner} role="status">
              <CheckCircle2 size={14} strokeWidth={1.5} aria-hidden="true" />
              <span>{history.statusMessage}</span>
            </div>
          )}

          {history.staleRevisionError && (
            <div className={styles.warningBanner} role="alert">
              <span>{history.staleRevisionError}</span>
              <div>
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<RefreshCw size={13} strokeWidth={1.5} />}
                  onClick={() => void history.refresh()}
                >
                  Refresh history
                </Button>
              </div>
            </div>
          )}

          {history.error && (
            <div className={styles.errorBanner} role="alert">
              {history.error}
            </div>
          )}

          {history.loading ? (
            <LoadingState label="Loading snapshots" />
          ) : history.snapshots.length === 0 ? (
            <div className={styles.emptyState}>
              <p className={styles.emptyTitle}>No snapshots yet</p>
              <p className={styles.emptyDesc}>
                Create a named snapshot to capture the current shared canvas state before major changes.
              </p>
            </div>
          ) : (
            <>
              <div className={styles.timeline}>
                {history.snapshots.map((snap) => {
                  const isCurrent = Boolean(activeRevision && snap.documentRevision === activeRevision);
                  const isSelected = history.selectedDetail?.id === snap.id;

                  return (
                    <button
                      key={snap.id}
                      type="button"
                      className={`${styles.snapshotCard} ${
                        isSelected ? styles.snapshotCardSelected : ''
                      }`}
                      data-testid={`snapshot-item-${snap.id}`}
                      onClick={() => void history.selectSnapshot(snap.id)}
                    >
                      <div className={styles.snapshotTop}>
                        <span className={styles.snapshotName}>{snap.name}</span>
                      </div>

                      <span className={styles.metaLine}>
                        {snap.createdBy.name} · {formatRelativeTime(snap.createdAt)}
                      </span>

                      <div className={styles.badgeRow}>
                        {isCurrent && (
                          <span className={`${styles.monoTag} ${styles.currentTag}`}>Current</span>
                        )}
                        {snap.isAutoSafety && (
                          <span className={`${styles.monoTag} ${styles.safetyTag}`}>
                            Safety backup
                          </span>
                        )}
                        <span className={styles.monoTag}>
                          {snap.nodeCount} {snap.nodeCount === 1 ? 'object' : 'objects'}
                        </span>
                        <span className={styles.monoTag}>{snap.edgeCount} edges</span>
                        <span className={styles.monoTag}>{formatBytes(snap.sizeBytes)}</span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {history.loadingDetail && <LoadingState label="Loading snapshot preview" />}

              {!history.loadingDetail && history.selectedDetail && (
                <section
                  className={styles.previewBox}
                  aria-label="Snapshot preview"
                  data-testid="snapshot-preview"
                >
                  <div className={styles.previewHeader}>
                    <h3 className={styles.previewTitle}>
                      Preview · {history.selectedDetail.name}
                    </h3>
                    <span className={styles.monoTag}>
                      {history.selectedDetail.documentRevision}
                    </span>
                  </div>

                  {history.selectedDetail.preview.nodes.length === 0 ? (
                    <p className={styles.previewNote}>Empty canvas snapshot (0 objects).</p>
                  ) : (
                    <div className={styles.previewList}>
                      {history.selectedDetail.preview.nodes.map((node) => (
                        <div key={node.id} className={styles.previewItem}>
                          <span className={styles.previewSummary}>{node.summary}</span>
                          <span className={styles.monoTag}>{node.type}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {isOwner ? (
                    <Button
                      variant="primary"
                      size="sm"
                      fullWidth
                      disabled={history.restoring}
                      icon={<RotateCcw size={14} strokeWidth={1.5} />}
                      onClick={() => setConfirmTarget(history.selectedDetail)}
                    >
                      Restore this version
                    </Button>
                  ) : (
                    <p className={styles.previewNote}>
                      Only workspace owners can restore snapshots.
                    </p>
                  )}
                </section>
              )}
            </>
          )}
        </div>
      </aside>

      <RestoreConfirmDialog
        snapshot={confirmTarget}
        restoring={history.restoring}
        onCancel={() => setConfirmTarget(null)}
        onConfirm={() => void handleConfirmRestore()}
      />
    </>
  );
}
