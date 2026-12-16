import { apiRequest } from '../../../lib/api-client';
import type {
  RestoreSnapshotResponse,
  SnapshotDetail,
  SnapshotSummary,
} from '../types/snapshot.types';

export async function listSnapshots(
  workspaceId: string,
  limit = 50
): Promise<{ snapshots: SnapshotSummary[]; currentRevision: string }> {
  const res = await apiRequest<{ snapshots: SnapshotSummary[]; currentRevision: string }>(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/snapshots?limit=${limit}`
  );
  return res.data;
}

export async function createSnapshot(
  workspaceId: string,
  name: string
): Promise<SnapshotSummary> {
  const res = await apiRequest<{ snapshot: SnapshotSummary }>(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/snapshots`,
    {
      method: 'POST',
      body: { name },
    }
  );
  return res.data.snapshot;
}

export async function getSnapshotDetail(
  workspaceId: string,
  snapshotId: string
): Promise<SnapshotDetail> {
  const res = await apiRequest<{ snapshot: SnapshotDetail }>(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/snapshots/${encodeURIComponent(snapshotId)}`
  );
  return res.data.snapshot;
}

export async function restoreSnapshot(
  workspaceId: string,
  snapshotId: string,
  expectedRevision?: string
): Promise<RestoreSnapshotResponse> {
  const res = await apiRequest<RestoreSnapshotResponse>(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/snapshots/${encodeURIComponent(snapshotId)}/restore`,
    {
      method: 'POST',
      body: expectedRevision ? { expectedRevision } : {},
    }
  );
  return res.data;
}
