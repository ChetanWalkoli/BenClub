import { useOptionalCollaboration } from './useCollaboration';
import type { CollaboratorUser } from '../types/collaboration.types';

const EMPTY_USERS: CollaboratorUser[] = [];

export function useAwareness() {
  const ctx = useOptionalCollaboration();
  return {
    collaborators: ctx?.collaborators ?? [],
    remoteCursors: ctx?.remoteCursors ?? [],
    remoteSelectionByNodeId: ctx?.remoteSelectionByNodeId ?? new Map<string, CollaboratorUser[]>(),
    updateLocalCursor: ctx?.updateLocalCursor ?? (() => {}),
  };
}

export function useNodeRemoteSelectors(nodeId: string): CollaboratorUser[] {
  const ctx = useOptionalCollaboration();
  return ctx?.remoteSelectionByNodeId.get(nodeId) ?? EMPTY_USERS;
}
