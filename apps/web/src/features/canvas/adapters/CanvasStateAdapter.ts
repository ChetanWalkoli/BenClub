import type {
  CanvasEdge,
  CanvasEdgePatch,
  CanvasNode,
  CanvasNodePatch,
  CanvasSnapshot,
} from '../types/canvas.types';

export interface MutationOptions {
  /**
   * When false, updates state without pushing an undo checkpoint (e.g. mid-drag frame updates).
   * Defaults to true.
   */
  recordHistory?: boolean;
}

export interface CanvasBatchInsert {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
}

/**
 * Storage-agnostic document contract separating React Flow UI from underlying canvas state.
 *
 * Day 2: Backed by `LocalCanvasAdapter` (in-memory Maps + optional temporary local draft).
 * Day 3: Replaced by `YjsCanvasAdapter` backed by a shared `Y.Doc` (`nodes` & `edges` Y.Maps)
 *        without rewriting canvas components or React Flow handlers.
 */
export interface CanvasStateAdapter {
  readonly roomId: string;

  getSnapshot(): CanvasSnapshot;
  subscribe(listener: () => void): () => void;

  addNode(node: CanvasNode, options?: MutationOptions): void;
  addNodes(nodes: CanvasNode[], options?: MutationOptions): void;
  updateNode(id: string, changes: CanvasNodePatch, options?: MutationOptions): void;
  updateNodes(
    updates: Array<{ id: string; changes: CanvasNodePatch }>,
    options?: MutationOptions
  ): void;
  deleteNodes(ids: string[], options?: MutationOptions): void;

  addEdge(edge: CanvasEdge, options?: MutationOptions): void;
  updateEdge(id: string, changes: CanvasEdgePatch, options?: MutationOptions): void;
  deleteEdges(ids: string[], options?: MutationOptions): void;

  /**
   * Atomically inserts a validated batch of nodes and edges in a single logical transaction
   * (e.g. user-approved AI canvas or roadmap proposals) so one Undo reverses the entire insertion.
   */
  applyBatch(batch: CanvasBatchInsert, options?: MutationOptions): void;

  /**
   * Explicit history checkpoint helper used before continuous gestures (such as node drag/resize)
   * so the entire drag collapses into a single undoable action.
   */
  checkpoint(): void;
  undo(): boolean;
  redo(): boolean;
  canUndo(): boolean;
  canRedo(): boolean;

  dispose(): void;
}
