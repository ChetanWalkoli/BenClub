import type { WorkspaceRole } from '../../../types/api';

export type CollaborationConnectionStatus =
  | 'connecting'
  | 'connected'
  | 'synchronizing'
  | 'synced'
  | 'reconnecting'
  | 'disconnected'
  | 'error';

export interface CollaboratorUser {
  id: string;
  name: string;
  role: WorkspaceRole;
  color: string;
}

export interface CollaboratorCursor {
  x: number;
  y: number;
}

export interface RemoteCollaboratorState {
  clientId: number;
  user: CollaboratorUser;
  cursor: CollaboratorCursor | null;
  selectedNodeIds: string[];
  isSelf: boolean;
}
