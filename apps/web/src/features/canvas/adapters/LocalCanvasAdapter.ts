import type {
  CanvasEdge,
  CanvasEdgePatch,
  CanvasNode,
  CanvasNodePatch,
  CanvasSnapshot,
} from '../types/canvas.types';
import {
  deserializeCanvasSnapshot,
  serializeCanvasSnapshot,
} from '../utils/canvasSerialization';
import { isConnectionValid } from '../utils/createEdge';
import type { CanvasBatchInsert, CanvasStateAdapter, MutationOptions } from './CanvasStateAdapter';

interface HistoryEntry {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
}

export interface LocalCanvasAdapterOptions {
  /**
   * @temporary Day 2 only: isolates optional local draft storage per collaborationRoomId
   * so browser refreshes keep work before Day 3/4 Yjs + IndexedDB persistence is introduced.
   */
  persistDraft?: boolean;
  initialSnapshot?: CanvasSnapshot;
  maxHistory?: number;
}

const DRAFT_STORAGE_PREFIX = 'benclub:day2-draft:';

function cloneNodes(nodes: Iterable<CanvasNode>): CanvasNode[] {
  return Array.from(nodes, (node) => ({
    ...node,
    position: { ...node.position },
    dimensions: { ...node.dimensions },
    data: { ...node.data },
    ...(node.style ? { style: { ...node.style } } : {}),
  }));
}

function cloneEdges(edges: Iterable<CanvasEdge>): CanvasEdge[] {
  return Array.from(edges, (edge) => ({
    ...edge,
    ...(edge.style ? { style: { ...edge.style } } : {}),
  }));
}

/**
 * Day 2 local implementation of `CanvasStateAdapter`.
 * Mirrors future Yjs `Y.Map` keyed collections (`nodes` and `edges`) so Day 3
 * can swap in a `YjsCanvasAdapter` without modifying React Flow UI code.
 */
export class LocalCanvasAdapter implements CanvasStateAdapter {
  public readonly roomId: string;

  private readonly nodes = new Map<string, CanvasNode>();
  private readonly edges = new Map<string, CanvasEdge>();
  private readonly listeners = new Set<() => void>();
  private readonly persistDraft: boolean;
  private readonly maxHistory: number;

  private undoStack: HistoryEntry[] = [];
  private redoStack: HistoryEntry[] = [];
  private cachedSnapshot: CanvasSnapshot;

  constructor(roomId: string, options: LocalCanvasAdapterOptions = {}) {
    this.roomId = roomId;
    this.persistDraft = options.persistDraft ?? true;
    this.maxHistory = options.maxHistory ?? 50;

    const loaded = options.initialSnapshot ?? this.loadTemporaryDraft();
    if (loaded) {
      for (const node of loaded.nodes) {
        this.nodes.set(node.id, node);
      }
      for (const edge of loaded.edges) {
        this.edges.set(edge.id, edge);
      }
    }

    this.cachedSnapshot = this.buildSnapshot(loaded?.updatedAt);
  }

  public getSnapshot(): CanvasSnapshot {
    return this.cachedSnapshot;
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public checkpoint(): void {
    this.pushUndoEntry();
  }

  public addNode(node: CanvasNode, options: MutationOptions = {}): void {
    this.addNodes([node], options);
  }

  public addNodes(nodesToAdd: CanvasNode[], options: MutationOptions = {}): void {
    if (nodesToAdd.length === 0) return;
    if (options.recordHistory !== false) {
      this.pushUndoEntry();
    }

    for (const node of nodesToAdd) {
      this.nodes.set(node.id, {
        ...node,
        position: { ...node.position },
        dimensions: { ...node.dimensions },
        data: { ...node.data },
        ...(node.style ? { style: { ...node.style } } : {}),
      });
    }

    this.commit();
  }

  public updateNode(id: string, changes: CanvasNodePatch, options: MutationOptions = {}): void {
    this.updateNodes([{ id, changes }], options);
  }

  public updateNodes(
    updates: Array<{ id: string; changes: CanvasNodePatch }>,
    options: MutationOptions = {}
  ): void {
    if (updates.length === 0) return;

    const validUpdates = updates.filter((u) => this.nodes.has(u.id));
    if (validUpdates.length === 0) return;

    if (options.recordHistory !== false) {
      this.pushUndoEntry();
    }

    const now = new Date().toISOString();
    for (const { id, changes } of validUpdates) {
      const existing = this.nodes.get(id);
      if (!existing) continue;

      const nextNode: CanvasNode = {
        ...existing,
        position: changes.position ? { ...changes.position } : existing.position,
        dimensions: changes.dimensions ? { ...changes.dimensions } : existing.dimensions,
        data: changes.data ? ({ ...existing.data, ...changes.data } as CanvasNode['data']) : existing.data,
        style: changes.style ? { ...existing.style, ...changes.style } : existing.style,
        updatedAt: now,
      };
      this.nodes.set(id, nextNode);
    }

    this.commit();
  }

  public deleteNodes(ids: string[], options: MutationOptions = {}): void {
    if (ids.length === 0) return;
    const idSet = new Set(ids.filter((id) => this.nodes.has(id)));
    if (idSet.size === 0) return;

    if (options.recordHistory !== false) {
      this.pushUndoEntry();
    }

    for (const id of idSet) {
      this.nodes.delete(id);
    }

    // Remove edges attached to deleted nodes to preserve referential integrity
    for (const [edgeId, edge] of this.edges.entries()) {
      if (idSet.has(edge.source) || idSet.has(edge.target)) {
        this.edges.delete(edgeId);
      }
    }

    this.commit();
  }

  public addEdge(edge: CanvasEdge, options: MutationOptions = {}): void {
    if (!this.nodes.has(edge.source) || !this.nodes.has(edge.target)) {
      return;
    }

    if (!isConnectionValid(edge, Array.from(this.edges.values()))) {
      return;
    }

    if (options.recordHistory !== false) {
      this.pushUndoEntry();
    }

    this.edges.set(edge.id, {
      ...edge,
      ...(edge.style ? { style: { ...edge.style } } : {}),
    });

    this.commit();
  }

  public updateEdge(id: string, changes: CanvasEdgePatch, options: MutationOptions = {}): void {
    const existing = this.edges.get(id);
    if (!existing) return;

    const candidate: CanvasEdge = {
      ...existing,
      ...changes,
      style: changes.style ? { ...existing.style, ...changes.style } : existing.style,
    };

    if (candidate.source === candidate.target) {
      return;
    }

    if (options.recordHistory !== false) {
      this.pushUndoEntry();
    }

    this.edges.set(id, candidate);
    this.commit();
  }

  public deleteEdges(ids: string[], options: MutationOptions = {}): void {
    if (ids.length === 0) return;
    const existingIds = ids.filter((id) => this.edges.has(id));
    if (existingIds.length === 0) return;

    if (options.recordHistory !== false) {
      this.pushUndoEntry();
    }

    for (const id of existingIds) {
      this.edges.delete(id);
    }

    this.commit();
  }

  public applyBatch(batch: CanvasBatchInsert, options: MutationOptions = {}): void {
    if (batch.nodes.length === 0 && batch.edges.length === 0) return;

    if (options.recordHistory !== false) {
      this.pushUndoEntry();
    }

    for (const node of batch.nodes) {
      if (this.nodes.has(node.id)) continue;
      this.nodes.set(node.id, {
        ...node,
        position: { ...node.position },
        dimensions: { ...node.dimensions },
        data: { ...node.data },
        ...(node.style ? { style: { ...node.style } } : {}),
      });
    }

    const existingEdges = Array.from(this.edges.values());
    for (const edge of batch.edges) {
      if (this.edges.has(edge.id)) continue;
      if (!this.nodes.has(edge.source) || !this.nodes.has(edge.target)) continue;
      if (!isConnectionValid(edge, existingEdges)) continue;
      const cloned: CanvasEdge = {
        ...edge,
        ...(edge.style ? { style: { ...edge.style } } : {}),
      };
      this.edges.set(cloned.id, cloned);
      existingEdges.push(cloned);
    }

    this.commit();
  }

  public undo(): boolean {
    const previous = this.undoStack.pop();
    if (!previous) return false;

    this.redoStack.push({
      nodes: cloneNodes(this.nodes.values()),
      edges: cloneEdges(this.edges.values()),
    });

    this.restoreEntry(previous);
    return true;
  }

  public redo(): boolean {
    const next = this.redoStack.pop();
    if (!next) return false;

    this.undoStack.push({
      nodes: cloneNodes(this.nodes.values()),
      edges: cloneEdges(this.edges.values()),
    });

    this.restoreEntry(next);
    return true;
  }

  public canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  public canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  public dispose(): void {
    this.listeners.clear();
  }

  private pushUndoEntry(): void {
    this.undoStack.push({
      nodes: cloneNodes(this.nodes.values()),
      edges: cloneEdges(this.edges.values()),
    });
    if (this.undoStack.length > this.maxHistory) {
      this.undoStack.shift();
    }
    this.redoStack = [];
  }

  private restoreEntry(entry: HistoryEntry): void {
    this.nodes.clear();
    for (const node of entry.nodes) {
      this.nodes.set(node.id, node);
    }
    this.edges.clear();
    for (const edge of entry.edges) {
      this.edges.set(edge.id, edge);
    }
    this.commit();
  }

  private buildSnapshot(updatedAt?: string): CanvasSnapshot {
    return {
      version: 1,
      roomId: this.roomId,
      nodes: cloneNodes(this.nodes.values()),
      edges: cloneEdges(this.edges.values()),
      updatedAt: updatedAt ?? new Date().toISOString(),
    };
  }

  private commit(): void {
    this.cachedSnapshot = this.buildSnapshot();
    this.saveTemporaryDraft(this.cachedSnapshot);
    for (const listener of this.listeners) {
      listener();
    }
  }

  private loadTemporaryDraft(): CanvasSnapshot | null {
    if (!this.persistDraft || typeof window === 'undefined') return null;
    try {
      const raw = window.localStorage.getItem(`${DRAFT_STORAGE_PREFIX}${this.roomId}`);
      if (!raw) return null;
      return deserializeCanvasSnapshot(raw);
    } catch {
      return null;
    }
  }

  private saveTemporaryDraft(snapshot: CanvasSnapshot): void {
    if (!this.persistDraft || typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(
        `${DRAFT_STORAGE_PREFIX}${this.roomId}`,
        serializeCanvasSnapshot(snapshot)
      );
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }
}
