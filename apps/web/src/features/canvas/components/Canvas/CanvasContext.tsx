/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext } from 'react';
import type { CanvasNodePatch } from '../../types/canvas.types';

export interface CanvasActionsContextValue {
  updateNode: (id: string, changes: CanvasNodePatch) => void;
  checkpoint: () => void;
}

const CanvasActionsContext = createContext<CanvasActionsContextValue | null>(null);

export const CanvasActionsProvider = CanvasActionsContext.Provider;

export function useCanvasActions(): CanvasActionsContextValue {
  const ctx = useContext(CanvasActionsContext);
  if (!ctx) {
    throw new Error('useCanvasActions must be used within CanvasActionsProvider');
  }
  return ctx;
}
