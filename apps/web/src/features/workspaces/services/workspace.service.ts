import { apiRequest } from '../../../lib/api-client';
import type { WorkspaceDetail, WorkspaceSummary } from '../../../types/api';

export interface CreateWorkspacePayload {
  name: string;
  description?: string;
}

export interface UpdateWorkspacePayload {
  name?: string;
  description?: string;
}

export async function listWorkspaces(search?: string): Promise<WorkspaceSummary[]> {
  const query = search && search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
  const res = await apiRequest<{ workspaces: WorkspaceSummary[] }>(`/api/workspaces${query}`);
  return res.data.workspaces;
}

export async function createWorkspace(payload: CreateWorkspacePayload): Promise<WorkspaceSummary> {
  const res = await apiRequest<{ workspace: WorkspaceSummary }>('/api/workspaces', {
    method: 'POST',
    body: payload,
  });
  return res.data.workspace;
}

export async function getWorkspace(id: string): Promise<WorkspaceDetail> {
  const res = await apiRequest<{ workspace: WorkspaceDetail }>(`/api/workspaces/${id}`);
  return res.data.workspace;
}

export async function updateWorkspace(
  id: string,
  payload: UpdateWorkspacePayload
): Promise<WorkspaceDetail> {
  const res = await apiRequest<{ workspace: WorkspaceDetail }>(`/api/workspaces/${id}`, {
    method: 'PATCH',
    body: payload,
  });
  return res.data.workspace;
}
