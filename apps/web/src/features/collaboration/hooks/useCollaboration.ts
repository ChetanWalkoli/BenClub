import { useContext } from 'react';
import {
  CollaborationContext,
  type CollaborationContextValue,
} from '../providers/YjsCollaborationProvider';

export function useCollaboration(): CollaborationContextValue {
  const ctx = useContext(CollaborationContext);
  if (!ctx) {
    throw new Error('useCollaboration must be used within YjsCollaborationProvider');
  }
  return ctx;
}

export function useOptionalCollaboration(): CollaborationContextValue | null {
  return useContext(CollaborationContext);
}
