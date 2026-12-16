import { create } from 'zustand';
import type { CanvasTool } from '../types/canvas.types';

/**
 * Transient canvas interface state only.
 * Shared document content (nodes, edges) lives exclusively in `CanvasStateAdapter`
 * so Day 3 Yjs integration stays cleanly separated from local UI state.
 */
interface CanvasUiState {
  activeTool: CanvasTool;
  selectedNodeIds: string[];
  selectedEdgeIds: string[];
  editingNodeId: string | null;
  zoom: number;
  setActiveTool: (tool: CanvasTool) => void;
  setSelection: (nodeIds: string[], edgeIds: string[]) => void;
  clearSelection: () => void;
  setEditingNodeId: (nodeId: string | null) => void;
  setZoom: (zoom: number) => void;
  reset: () => void;
}

export const useCanvasUiStore = create<CanvasUiState>((set) => ({
  activeTool: 'select',
  selectedNodeIds: [],
  selectedEdgeIds: [],
  editingNodeId: null,
  zoom: 1,
  setActiveTool: (activeTool) => set({ activeTool }),
  setSelection: (selectedNodeIds, selectedEdgeIds) => set({ selectedNodeIds, selectedEdgeIds }),
  clearSelection: () => set({ selectedNodeIds: [], selectedEdgeIds: [], editingNodeId: null }),
  setEditingNodeId: (editingNodeId) => set({ editingNodeId }),
  setZoom: (zoom) => set({ zoom }),
  reset: () =>
    set({
      activeTool: 'select',
      selectedNodeIds: [],
      selectedEdgeIds: [],
      editingNodeId: null,
      zoom: 1,
    }),
}));
