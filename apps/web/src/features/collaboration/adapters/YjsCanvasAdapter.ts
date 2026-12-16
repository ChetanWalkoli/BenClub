import * as Y from 'yjs';
import type {
  CanvasBatchInsert,
  CanvasStateAdapter,
  MutationOptions,
} from '../../canvas/adapters/CanvasStateAdapter';
import type {
  CanvasEdge,
  CanvasEdgePatch,
  CanvasEdgeType,
  CanvasNode,
  CanvasNodePatch,
  CanvasNodeType,
  CanvasSnapshot,
  ShapeKind,
  StickyTone,
} from '../../canvas/types/canvas.types';
import { isConnectionValid } from '../../canvas/utils/createEdge';

export const LOCAL_CANVAS_ORIGIN = Symbol('benclub-local-canvas');
export const MIGRATION_CANVAS_ORIGIN = Symbol('benclub-draft-migration');

/**
 * Computes a minimal character-level prefix/suffix diff and splices it into a Y.Text,
 * preserving concurrent edits made by other collaborators elsewhere in the same text.
 */
export function applyMinimalTextDiff(yText: Y.Text, nextValue: string): void {
  const current = yText.toString();
  if (current === nextValue) return;

  let start = 0;
  const minLen = Math.min(current.length, nextValue.length);
  while (start < minLen && current.charCodeAt(start) === nextValue.charCodeAt(start)) {
    start += 1;
  }

  let currentEnd = current.length;
  let nextEnd = nextValue.length;
  while (
    currentEnd > start &&
    nextEnd > start &&
    current.charCodeAt(currentEnd - 1) === nextValue.charCodeAt(nextEnd - 1)
  ) {
    currentEnd -= 1;
    nextEnd -= 1;
  }

  const deleteCount = currentEnd - start;
  const insertText = nextValue.slice(start, nextEnd);

  if (deleteCount > 0) {
    yText.delete(start, deleteCount);
  }
  if (insertText.length > 0) {
    yText.insert(start, insertText);
  }
}

function readYTextOrString(map: Y.Map<unknown>, key: string, fallback = ''): string {
  const raw = map.get(key);
  if (raw instanceof Y.Text) return raw.toString();
  if (typeof raw === 'string') return raw;
  return fallback;
}

function readNumber(map: Y.Map<unknown>, key: string, fallback: number): number {
  const raw = map.get(key);
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback;
}

function readString(map: Y.Map<unknown>, key: string, fallback = ''): string {
  const raw = map.get(key);
  return typeof raw === 'string' ? raw : fallback;
}

function writeNodeToYMap(node: CanvasNode): Y.Map<unknown> {
  const nodeMap = new Y.Map<unknown>();
  nodeMap.set('id', node.id);
  nodeMap.set('type', node.type);
  nodeMap.set('x', node.position.x);
  nodeMap.set('y', node.position.y);
  nodeMap.set('width', node.dimensions.width);
  nodeMap.set('height', node.dimensions.height);
  nodeMap.set('createdAt', node.createdAt);
  nodeMap.set('updatedAt', node.updatedAt);
  if (node.createdBy) {
    nodeMap.set('createdBy', node.createdBy);
  }

  switch (node.type) {
    case 'sticky': {
      const data = node.data as { content: string; tone: StickyTone };
      nodeMap.set('content', new Y.Text(data.content));
      nodeMap.set('tone', data.tone);
      break;
    }
    case 'text': {
      const data = node.data as { content: string };
      nodeMap.set('content', new Y.Text(data.content));
      break;
    }
    case 'diagram': {
      const data = node.data as { title: string; description: string; tag?: string };
      nodeMap.set('title', new Y.Text(data.title));
      nodeMap.set('description', new Y.Text(data.description));
      if (data.tag) {
        nodeMap.set('tag', data.tag);
      }
      break;
    }
    case 'shape': {
      const data = node.data as { shapeKind: ShapeKind; label: string };
      nodeMap.set('shapeKind', data.shapeKind);
      nodeMap.set('label', new Y.Text(data.label));
      break;
    }
  }

  return nodeMap;
}

function readNodeFromYMap(key: string, nodeMap: Y.Map<unknown>): CanvasNode | null {
  const type = nodeMap.get('type') as CanvasNodeType | undefined;
  if (type !== 'sticky' && type !== 'text' && type !== 'diagram' && type !== 'shape') {
    return null;
  }

  const id = readString(nodeMap, 'id', key);
  const position = {
    x: readNumber(nodeMap, 'x', 0),
    y: readNumber(nodeMap, 'y', 0),
  };
  const dimensions = {
    width: Math.max(48, readNumber(nodeMap, 'width', 200)),
    height: Math.max(40, readNumber(nodeMap, 'height', 120)),
  };
  const createdAt = readString(nodeMap, 'createdAt', new Date(0).toISOString());
  const updatedAt = readString(nodeMap, 'updatedAt', createdAt);
  const createdBy = readString(nodeMap, 'createdBy') || undefined;

  const base = {
    id,
    position,
    dimensions,
    createdAt,
    updatedAt,
    ...(createdBy ? { createdBy } : {}),
  };

  switch (type) {
    case 'sticky': {
      const rawTone = readString(nodeMap, 'tone', 'butter');
      const tone: StickyTone =
        rawTone === 'sage' || rawTone === 'clay' || rawTone === 'stone' ? rawTone : 'butter';
      return {
        ...base,
        type: 'sticky',
        data: {
          content: readYTextOrString(nodeMap, 'content'),
          tone,
        },
        style: { tone },
      };
    }
    case 'text':
      return {
        ...base,
        type: 'text',
        data: {
          content: readYTextOrString(nodeMap, 'content'),
        },
      };
    case 'diagram': {
      const tag = readString(nodeMap, 'tag') || undefined;
      return {
        ...base,
        type: 'diagram',
        data: {
          title: readYTextOrString(nodeMap, 'title', 'Untitled component'),
          description: readYTextOrString(nodeMap, 'description'),
          ...(tag ? { tag } : {}),
        },
      };
    }
    case 'shape': {
      const rawKind = readString(nodeMap, 'shapeKind', 'rectangle');
      const shapeKind: ShapeKind = rawKind === 'circle' ? 'circle' : 'rectangle';
      return {
        ...base,
        type: 'shape',
        data: {
          shapeKind,
          label: readYTextOrString(nodeMap, 'label'),
        },
      };
    }
  }
}

function writeEdgeToYMap(edge: CanvasEdge): Y.Map<unknown> {
  const edgeMap = new Y.Map<unknown>();
  edgeMap.set('id', edge.id);
  edgeMap.set('source', edge.source);
  edgeMap.set('target', edge.target);
  edgeMap.set('sourceHandle', edge.sourceHandle ?? null);
  edgeMap.set('targetHandle', edge.targetHandle ?? null);
  edgeMap.set('type', edge.type);
  edgeMap.set('label', new Y.Text(edge.label ?? ''));
  if (edge.style?.dashed) {
    edgeMap.set('dashed', true);
  }
  return edgeMap;
}

function readEdgeFromYMap(key: string, edgeMap: Y.Map<unknown>): CanvasEdge | null {
  const source = readString(edgeMap, 'source');
  const target = readString(edgeMap, 'target');
  if (!source || !target || source === target) return null;

  const rawType = readString(edgeMap, 'type', 'smoothstep');
  const type: CanvasEdgeType =
    rawType === 'straight' || rawType === 'bezier' ? rawType : 'smoothstep';
  const sourceHandle = edgeMap.get('sourceHandle');
  const targetHandle = edgeMap.get('targetHandle');
  const label = readYTextOrString(edgeMap, 'label');
  const dashed = edgeMap.get('dashed') === true;

  return {
    id: readString(edgeMap, 'id', key),
    source,
    target,
    sourceHandle: typeof sourceHandle === 'string' ? sourceHandle : null,
    targetHandle: typeof targetHandle === 'string' ? targetHandle : null,
    type,
    ...(label ? { label } : {}),
    ...(dashed ? { style: { dashed: true } } : {}),
  };
}

function ensureYTextField(nodeMap: Y.Map<unknown>, key: string, nextValue: string): void {
  const existing = nodeMap.get(key);
  if (existing instanceof Y.Text) {
    applyMinimalTextDiff(existing, nextValue);
  } else {
    nodeMap.set(key, new Y.Text(nextValue));
  }
}

export interface YjsCanvasAdapterOptions {
  localOrigin?: symbol | string;
}

/**
 * Yjs CRDT-backed implementation of `CanvasStateAdapter`.
 *
 * Shared document layout:
 * - `doc.getMap('nodes')`: `Y.Map<nodeId, Y.Map>` (independent x/y/width/height + Y.Text fields)
 * - `doc.getMap('edges')`: `Y.Map<edgeId, Y.Map>`
 * - `doc.getMap('metadata')`: `Y.Map`
 *
 * Local mutations run inside transactions tagged with `localOrigin`, tracked exclusively
 * by `Y.UndoManager` so each collaborator only undoes their own edits.
 */
export class YjsCanvasAdapter implements CanvasStateAdapter {
  public readonly roomId: string;
  public readonly doc: Y.Doc;
  public readonly localOrigin: symbol | string;

  private readonly nodesMap: Y.Map<Y.Map<unknown>>;
  private readonly edgesMap: Y.Map<Y.Map<unknown>>;
  private readonly metadataMap: Y.Map<unknown>;
  private readonly undoManager: Y.UndoManager;
  private readonly listeners = new Set<() => void>();

  private cachedSnapshot: CanvasSnapshot;
  private disposed = false;

  constructor(roomId: string, doc: Y.Doc, options: YjsCanvasAdapterOptions = {}) {
    this.roomId = roomId;
    this.doc = doc;
    this.localOrigin = options.localOrigin ?? LOCAL_CANVAS_ORIGIN;

    this.nodesMap = doc.getMap<Y.Map<unknown>>('nodes');
    this.edgesMap = doc.getMap<Y.Map<unknown>>('edges');
    this.metadataMap = doc.getMap<unknown>('metadata');

    this.undoManager = new Y.UndoManager([this.nodesMap, this.edgesMap], {
      trackedOrigins: new Set([this.localOrigin]),
      captureTimeout: 400,
    });

    this.cachedSnapshot = this.buildSnapshot();

    this.nodesMap.observeDeep(this.handleSharedChange);
    this.edgesMap.observeDeep(this.handleSharedChange);
    this.undoManager.on('stack-item-added', this.handleUndoStackChange);
    this.undoManager.on('stack-item-popped', this.handleUndoStackChange);
    this.undoManager.on('stack-cleared', this.handleUndoStackChange);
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
    this.undoManager.stopCapturing();
  }

  public addNode(node: CanvasNode, options: MutationOptions = {}): void {
    this.addNodes([node], options);
  }

  public addNodes(nodesToAdd: CanvasNode[], options: MutationOptions = {}): void {
    if (nodesToAdd.length === 0) return;
    const origin = options.recordHistory === false ? null : this.localOrigin;

    this.doc.transact(() => {
      for (const node of nodesToAdd) {
        this.nodesMap.set(node.id, writeNodeToYMap(node));
      }
      this.touchMetadata();
    }, origin);
  }

  public updateNode(id: string, changes: CanvasNodePatch, options: MutationOptions = {}): void {
    this.updateNodes([{ id, changes }], options);
  }

  public updateNodes(
    updates: Array<{ id: string; changes: CanvasNodePatch }>,
    _options: MutationOptions = {}
  ): void {
    if (updates.length === 0) return;
    // Always tag local user updates with localOrigin so Y.UndoManager tracks continuous
    // drags/resizes cleanly (coalesced between checkpoint() calls via captureTimeout).
    const origin = this.localOrigin;

    this.doc.transact(() => {
      const now = new Date().toISOString();
      let mutated = false;

      for (const { id, changes } of updates) {
        const nodeMap = this.nodesMap.get(id);
        if (!(nodeMap instanceof Y.Map)) continue;

        if (changes.position) {
          if (nodeMap.get('x') !== changes.position.x) {
            nodeMap.set('x', changes.position.x);
            mutated = true;
          }
          if (nodeMap.get('y') !== changes.position.y) {
            nodeMap.set('y', changes.position.y);
            mutated = true;
          }
        }

        if (changes.dimensions) {
          if (nodeMap.get('width') !== changes.dimensions.width) {
            nodeMap.set('width', changes.dimensions.width);
            mutated = true;
          }
          if (nodeMap.get('height') !== changes.dimensions.height) {
            nodeMap.set('height', changes.dimensions.height);
            mutated = true;
          }
        }

        if (changes.data) {
          const patch = changes.data;
          if (typeof patch.content === 'string') {
            ensureYTextField(nodeMap, 'content', patch.content);
            mutated = true;
          }
          if (typeof patch.tone === 'string') {
            nodeMap.set('tone', patch.tone);
            mutated = true;
          }
          if (typeof patch.title === 'string') {
            ensureYTextField(nodeMap, 'title', patch.title);
            mutated = true;
          }
          if (typeof patch.description === 'string') {
            ensureYTextField(nodeMap, 'description', patch.description);
            mutated = true;
          }
          if (typeof patch.tag === 'string') {
            nodeMap.set('tag', patch.tag);
            mutated = true;
          }
          if (typeof patch.shapeKind === 'string') {
            nodeMap.set('shapeKind', patch.shapeKind);
            mutated = true;
          }
          if (typeof patch.label === 'string') {
            ensureYTextField(nodeMap, 'label', patch.label);
            mutated = true;
          }
        }

        if (changes.style?.tone) {
          nodeMap.set('tone', changes.style.tone);
          mutated = true;
        }

        if (mutated) {
          nodeMap.set('updatedAt', now);
        }
      }

      if (mutated) {
        this.touchMetadata();
      }
    }, origin);
  }

  public deleteNodes(ids: string[], options: MutationOptions = {}): void {
    if (ids.length === 0) return;
    const idSet = new Set(ids.filter((id) => this.nodesMap.has(id)));
    if (idSet.size === 0) return;

    const origin = options.recordHistory === false ? null : this.localOrigin;

    this.doc.transact(() => {
      for (const id of idSet) {
        this.nodesMap.delete(id);
      }

      // Clean up orphaned edges attached to deleted nodes
      const edgesToDelete: string[] = [];
      this.edgesMap.forEach((edgeMap, edgeId) => {
        if (!(edgeMap instanceof Y.Map)) return;
        const source = readString(edgeMap, 'source');
        const target = readString(edgeMap, 'target');
        if (idSet.has(source) || idSet.has(target)) {
          edgesToDelete.push(edgeId);
        }
      });
      for (const edgeId of edgesToDelete) {
        this.edgesMap.delete(edgeId);
      }

      this.touchMetadata();
    }, origin);
  }

  public addEdge(edge: CanvasEdge, options: MutationOptions = {}): void {
    if (!this.nodesMap.has(edge.source) || !this.nodesMap.has(edge.target)) {
      return;
    }

    if (!isConnectionValid(edge, this.cachedSnapshot.edges)) {
      return;
    }

    const origin = options.recordHistory === false ? null : this.localOrigin;

    this.doc.transact(() => {
      this.edgesMap.set(edge.id, writeEdgeToYMap(edge));
      this.touchMetadata();
    }, origin);
  }

  public updateEdge(id: string, changes: CanvasEdgePatch, options: MutationOptions = {}): void {
    const edgeMap = this.edgesMap.get(id);
    if (!(edgeMap instanceof Y.Map)) return;

    const nextSource = changes.source ?? readString(edgeMap, 'source');
    const nextTarget = changes.target ?? readString(edgeMap, 'target');
    if (nextSource === nextTarget) return;

    const origin = options.recordHistory === false ? null : this.localOrigin;

    this.doc.transact(() => {
      if (changes.source !== undefined) edgeMap.set('source', changes.source);
      if (changes.target !== undefined) edgeMap.set('target', changes.target);
      if (changes.sourceHandle !== undefined) edgeMap.set('sourceHandle', changes.sourceHandle);
      if (changes.targetHandle !== undefined) edgeMap.set('targetHandle', changes.targetHandle);
      if (changes.type !== undefined) edgeMap.set('type', changes.type);
      if (changes.label !== undefined) {
        ensureYTextField(edgeMap, 'label', changes.label);
      }
      if (changes.style?.dashed !== undefined) {
        edgeMap.set('dashed', changes.style.dashed);
      }
      this.touchMetadata();
    }, origin);
  }

  public deleteEdges(ids: string[], options: MutationOptions = {}): void {
    if (ids.length === 0) return;
    const existing = ids.filter((id) => this.edgesMap.has(id));
    if (existing.length === 0) return;

    const origin = options.recordHistory === false ? null : this.localOrigin;

    this.doc.transact(() => {
      for (const id of existing) {
        this.edgesMap.delete(id);
      }
      this.touchMetadata();
    }, origin);
  }

  public applyBatch(batch: CanvasBatchInsert, options: MutationOptions = {}): void {
    if (batch.nodes.length === 0 && batch.edges.length === 0) return;

    const recordHistory = options.recordHistory !== false;
    const origin = recordHistory ? this.localOrigin : null;

    // Isolate the entire batch as a single undoable stack item in Y.UndoManager
    if (recordHistory) {
      this.undoManager.stopCapturing();
    }

    this.doc.transact(() => {
      let mutated = false;

      for (const node of batch.nodes) {
        if (this.nodesMap.has(node.id)) continue;
        this.nodesMap.set(node.id, writeNodeToYMap(node));
        mutated = true;
      }

      const existingEdges = [...this.cachedSnapshot.edges];
      for (const edge of batch.edges) {
        if (this.edgesMap.has(edge.id)) continue;
        if (!this.nodesMap.has(edge.source) || !this.nodesMap.has(edge.target)) continue;
        if (!isConnectionValid(edge, existingEdges)) continue;
        this.edgesMap.set(edge.id, writeEdgeToYMap(edge));
        existingEdges.push(edge);
        mutated = true;
      }

      if (mutated) {
        this.touchMetadata();
      }
    }, origin);

    if (recordHistory) {
      this.undoManager.stopCapturing();
    }
  }

  public undo(): boolean {
    if (!this.undoManager.canUndo()) return false;
    this.undoManager.undo();
    return true;
  }

  public redo(): boolean {
    if (!this.undoManager.canRedo()) return false;
    this.undoManager.redo();
    return true;
  }

  public canUndo(): boolean {
    return this.undoManager.canUndo();
  }

  public canRedo(): boolean {
    return this.undoManager.canRedo();
  }

  /**
   * Returns a node's underlying Y.Text field for direct collaborative text operations/tests.
   */
  public getNodeYText(
    nodeId: string,
    field: 'content' | 'title' | 'description' | 'label'
  ): Y.Text | null {
    const nodeMap = this.nodesMap.get(nodeId);
    if (!(nodeMap instanceof Y.Map)) return null;
    const value = nodeMap.get(field);
    return value instanceof Y.Text ? value : null;
  }

  /**
   * Encodes the full Yjs document state for Day 4 persistence compatibility.
   */
  public encodeStateAsUpdate(): Uint8Array {
    return Y.encodeStateAsUpdate(this.doc);
  }

  /**
   * Idempotently imports a Day 2 local snapshot ONLY when the shared Yjs document is empty.
   * Never overwrites an existing collaborative document.
   */
  public importSnapshotIfEmpty(snapshot: CanvasSnapshot): boolean {
    if (this.nodesMap.size > 0 || this.edgesMap.size > 0) {
      return false;
    }

    if (snapshot.nodes.length === 0 && snapshot.edges.length === 0) {
      return false;
    }

    const migrationKey = `draft:${snapshot.roomId}:${snapshot.updatedAt}`;
    if (this.metadataMap.get('importedDraftKey') === migrationKey) {
      return false;
    }

    this.doc.transact(() => {
      if (this.nodesMap.size > 0) return;
      for (const node of snapshot.nodes) {
        if (!this.nodesMap.has(node.id)) {
          this.nodesMap.set(node.id, writeNodeToYMap(node));
        }
      }
      for (const edge of snapshot.edges) {
        if (
          edge.source !== edge.target &&
          this.nodesMap.has(edge.source) &&
          this.nodesMap.has(edge.target) &&
          !this.edgesMap.has(edge.id)
        ) {
          this.edgesMap.set(edge.id, writeEdgeToYMap(edge));
        }
      }
      this.metadataMap.set('importedDraftKey', migrationKey);
      this.touchMetadata();
    }, MIGRATION_CANVAS_ORIGIN);

    return true;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.nodesMap.unobserveDeep(this.handleSharedChange);
    this.edgesMap.unobserveDeep(this.handleSharedChange);
    this.undoManager.off('stack-item-added', this.handleUndoStackChange);
    this.undoManager.off('stack-item-popped', this.handleUndoStackChange);
    this.undoManager.off('stack-cleared', this.handleUndoStackChange);
    this.undoManager.destroy();
    this.listeners.clear();
  }

  private touchMetadata(): void {
    this.metadataMap.set('roomId', this.roomId);
    this.metadataMap.set('updatedAt', new Date().toISOString());
  }

  private readonly handleSharedChange = (): void => {
    if (this.disposed) return;
    this.cachedSnapshot = this.buildSnapshot();
    this.notify();
  };

  private readonly handleUndoStackChange = (): void => {
    if (this.disposed) return;
    this.notify();
  };

  private notify(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  private buildSnapshot(): CanvasSnapshot {
    const nodes: CanvasNode[] = [];
    this.nodesMap.forEach((nodeMap, key) => {
      if (!(nodeMap instanceof Y.Map)) return;
      const parsed = readNodeFromYMap(key, nodeMap);
      if (parsed) nodes.push(parsed);
    });

    // Deterministic order by createdAt then id so React Flow renders consistently across replicas
    nodes.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));

    const nodeIds = new Set(nodes.map((n) => n.id));
    const edges: CanvasEdge[] = [];
    this.edgesMap.forEach((edgeMap, key) => {
      if (!(edgeMap instanceof Y.Map)) return;
      const parsed = readEdgeFromYMap(key, edgeMap);
      if (parsed && nodeIds.has(parsed.source) && nodeIds.has(parsed.target)) {
        edges.push(parsed);
      }
    });
    edges.sort((a, b) => a.id.localeCompare(b.id));

    const updatedAt = readString(this.metadataMap, 'updatedAt', new Date().toISOString());

    return {
      version: 1,
      roomId: this.roomId,
      nodes,
      edges,
      updatedAt,
    };
  }
}
