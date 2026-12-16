import type { WorkspaceRole } from '../../../types/api';

export type CollaborationConnectionStatus =
  | 'loading-local'
  | 'connecting'
  | 'connected'
  | 'synchronizing'
  | 'synced'
  | 'reconnecting'
  | 'disconnected'
  | 'error';

export type LocalPersistenceStatus = 'loading' | 'ready' | 'unavailable' | 'error';

export type ServerPersistenceStatus = 'idle' | 'saving' | 'saved' | 'error';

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
