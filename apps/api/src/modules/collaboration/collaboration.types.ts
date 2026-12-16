import type * as Y from 'yjs';
import type { WorkspaceRole } from '../../models/workspace-member.model.js';
import type { PersistenceStatusEvent } from './persistence/persistence.types.js';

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
 * Persistence contract invoked by `CollaborationRoom` across its lifecycle.
 * Day 4 implements this via `MongoRoomPersistence` (MongoDB binary snapshots + update log).
 */
export interface RoomPersistenceHook {
  loadDocument(roomId: string, doc: Y.Doc): Promise<void>;
  onDocumentUpdate(roomId: string, update: Uint8Array, doc: Y.Doc, origin?: unknown): void;
  unloadDocument(roomId: string, doc: Y.Doc): Promise<void>;
  onStatusChange?: (listener: (event: PersistenceStatusEvent) => void) => () => void;
  getRoomStatus?: (roomId: string) => PersistenceStatusEvent;
}

export interface CollaborationServerHandle {
  getActiveRoomCount(): number;
  getTotalClientCount(): number;
  getRoomClientCount(roomId: string): number;
  /**
   * Returns the active room's loaded Y.Doc if currently resident in memory,
   * or null if the room is inactive / not yet loaded. Callers MUST treat the
   * returned document as read-only unless performing coordinated server-side operations.
   */
  getActiveRoomDoc(roomId: string): Y.Doc | null;
  /**
   * Terminates active WebSocket connections belonging to a removed user in a room.
   */
  disconnectUserFromRoom(roomId: string, userId: string): void;
  close(): Promise<void>;
}
