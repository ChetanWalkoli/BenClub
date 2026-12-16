export type InvitationStatus = 'pending' | 'accepted' | 'revoked' | 'expired';

export interface InvitationSummary {
  id: string;
  workspaceId: string;
  role: 'editor';
  status: InvitationStatus;
  createdBy: { id: string; name: string };
  expiresAt: string;
  createdAt: string;
  acceptedBy: { id: string; name: string } | null;
  acceptedAt: string | null;
}

export interface CreateInvitationResponse {
  invitation: InvitationSummary;
  inviteUrl: string;
  rawToken: string;
}

export interface PublicInvitationLookup {
  valid: boolean;
  status: InvitationStatus | 'invalid';
  role?: 'editor';
  workspaceName?: string;
  inviterName?: string;
  expiresAt?: string;
}

export interface AcceptInvitationResponse {
  workspaceId: string;
  workspaceName: string;
  role: 'editor';
}
