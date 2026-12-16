import { useCollaboration } from './useCollaboration';

export function useCollaborationStatus() {
  const { status, isSynced } = useCollaboration();
  return { status, isSynced };
}
