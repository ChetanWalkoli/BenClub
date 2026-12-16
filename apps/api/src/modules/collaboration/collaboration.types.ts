import type * as Y from 'yjs';
import type { WorkspaceRole } from '../../models/workspace-member.model.js';

export interface AuthenticatedCollaborator {
  id: string;
  name: string;
  email: string;
  role: WorkspaceRole;
  color: string;
}

export interface AuthorizedUpgradeContext {
  roomId: string;
  workspaceId: string;
  collaborator: AuthenticatedCollaborator;
}

/**
 * Day 4 persistence integration contract.
 * Day 3 runs with an in-memory no-op implementation; Day 4 will supply a
 * MongoDB binary Yjs update store implementing this interface without
 * modifying the WebSocket upgrade or room sync machinery.
 */
export interface RoomPersistenceHook {
  loadDocument(roomId: string, doc: Y.Doc): Promise<void>;
  onDocumentUpdate(roomId: string, update: Uint8Array, doc: Y.Doc): void;
  unloadDocument(roomId: string, doc: Y.Doc): Promise<void>;
}

export interface CollaborationServerHandle {
  getActiveRoomCount(): number;
  getRoomClientCount(roomId: string): number;
  close(): Promise<void>;
}
