import { apiRequest } from '../../../lib/api-client';
import type { WorkspaceMemberInfo } from '../../../types/api';
import type {
  AcceptInvitationResponse,
  CreateInvitationResponse,
  InvitationSummary,
  PublicInvitationLookup,
} from '../types/invitation.types';

export async function listMembers(workspaceId: string): Promise<WorkspaceMemberInfo[]> {
  const res = await apiRequest<{ members: WorkspaceMemberInfo[] }>(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/members`
  );
  return res.data.members;
}

export async function removeMember(
  workspaceId: string,
  memberId: string
): Promise<{ removedMemberId: string; selfRemoved: boolean }> {
  const res = await apiRequest<{ removedMemberId: string; selfRemoved: boolean }>(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/members/${encodeURIComponent(memberId)}`,
    { method: 'DELETE' }
  );
  return res.data;
}

export async function createInvitation(
  workspaceId: string,
  expiresInHours: number
): Promise<CreateInvitationResponse> {
  const res = await apiRequest<CreateInvitationResponse>(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/invitations`,
    {
      method: 'POST',
      body: { expiresInHours },
    }
  );
  return res.data;
}

export async function listInvitations(workspaceId: string): Promise<InvitationSummary[]> {
  const res = await apiRequest<{ invitations: InvitationSummary[] }>(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/invitations`
  );
  return res.data.invitations;
}

export async function revokeInvitation(
  workspaceId: string,
  invitationId: string
): Promise<{ id: string; status: 'revoked' }> {
  const res = await apiRequest<{ id: string; status: 'revoked' }>(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/invitations/${encodeURIComponent(invitationId)}`,
    { method: 'DELETE' }
  );
  return res.data;
}

export async function lookupInvitation(token: string): Promise<PublicInvitationLookup> {
  const res = await apiRequest<{ invitation: PublicInvitationLookup }>(
    `/api/invitations/${encodeURIComponent(token)}`
  );
  return res.data.invitation;
}

export async function acceptInvitation(token: string): Promise<AcceptInvitationResponse> {
  const res = await apiRequest<AcceptInvitationResponse>(
    `/api/invitations/${encodeURIComponent(token)}/accept`,
    { method: 'POST' }
  );
  return res.data;
}
