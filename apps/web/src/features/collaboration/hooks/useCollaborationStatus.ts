import { useCollaboration } from './useCollaboration';

export function useCollaborationStatus() {
  const {
    status,
    isSynced,
    localPersistenceStatus,
    serverPersistenceStatus,
    lastSavedAt,
    persistenceError,
  } = useCollaboration();
  return {
    status,
    isSynced,
    localPersistenceStatus,
    serverPersistenceStatus,
    lastSavedAt,
    persistenceError,
  };
}
