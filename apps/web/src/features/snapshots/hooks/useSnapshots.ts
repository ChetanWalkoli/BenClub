import { useCallback, useEffect, useState } from 'react';
import { ApiClientError } from '../../../lib/api-client';
import * as snapshotService from '../services/snapshot.service';
import type { SnapshotDetail, SnapshotSummary } from '../types/snapshot.types';

export function useSnapshots(workspaceId: string) {
  const [snapshots, setSnapshots] = useState<SnapshotSummary[]>([]);
  const [currentRevision, setCurrentRevision] = useState<string>('');
  const [selectedDetail, setSelectedDetail] = useState<SnapshotDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [saving, setSaving] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [staleRevisionError, setStaleRevisionError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    setStaleRevisionError(null);
    try {
      const data = await snapshotService.listSnapshots(workspaceId);
      setSnapshots(data.snapshots);
      setCurrentRevision(data.currentRevision);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load version history');
    } finally {
      setLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const selectSnapshot = useCallback(
    async (snapshotId: string) => {
      setLoadingDetail(true);
      setError(null);
      try {
        const detail = await snapshotService.getSnapshotDetail(workspaceId, snapshotId);
        setSelectedDetail(detail);
      } catch (err) {
        setError(err instanceof ApiClientError ? err.message : 'Unable to load snapshot preview');
      } finally {
        setLoadingDetail(false);
      }
    },
    [workspaceId]
  );

  const createSnapshot = useCallback(
    async (name: string) => {
      setSaving(true);
      setError(null);
      setStatusMessage(null);
      try {
        const created = await snapshotService.createSnapshot(workspaceId, name);
        setStatusMessage(`Saved snapshot "${created.name}"`);
        await refresh();
        return true;
      } catch (err) {
        setError(err instanceof ApiClientError ? err.message : 'Unable to save snapshot');
        return false;
      } finally {
        setSaving(false);
      }
    },
    [refresh, workspaceId]
  );

  const restoreSnapshot = useCallback(
    async (snapshotId: string, expectedRevision?: string) => {
      setRestoring(true);
      setError(null);
      setStaleRevisionError(null);
      setStatusMessage(null);
      try {
        const res = await snapshotService.restoreSnapshot(
          workspaceId,
          snapshotId,
          expectedRevision
        );
        setStatusMessage(
          `Restored "${res.restoredSnapshot.name}". Safety backup saved automatically.`
        );
        await refresh();
        return true;
      } catch (err) {
        if (err instanceof ApiClientError && err.code === 'SNAPSHOT_STALE_REVISION') {
          setStaleRevisionError(err.message);
        } else {
          setError(err instanceof ApiClientError ? err.message : 'Unable to restore snapshot');
        }
        return false;
      } finally {
        setRestoring(false);
      }
    },
    [refresh, workspaceId]
  );

  return {
    snapshots,
    currentRevision,
    selectedDetail,
    setSelectedDetail,
    loading,
    loadingDetail,
    saving,
    restoring,
    error,
    staleRevisionError,
    statusMessage,
    refresh,
    selectSnapshot,
    createSnapshot,
    restoreSnapshot,
  };
}
