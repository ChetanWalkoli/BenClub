import * as Y from 'yjs';
import { computeCanvasRevisionFingerprint } from '../ai/canvas-context.service.js';
import type {
  AICanvasEdgeContext,
  AICanvasNodeContext,
} from '../ai/canvas-context.types.js';

export const SNAPSHOT_RESTORE_ORIGIN = Symbol('benclub-snapshot-restore');

export interface ExtractedCanvasNode {
  id: string;
  type: 'sticky' | 'text' | 'diagram' | 'shape';
  x: number;
  y: number;
  width: number;
  height: number;
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
  content?: string;
  tone?: 'butter' | 'sage' | 'clay' | 'stone';
  title?: string;
  description?: string;
  tag?: string;
  shapeKind?: 'rectangle' | 'circle';
  label?: string;
}

export interface ExtractedCanvasEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle: string | null;
  targetHandle: string | null;
  type: 'smoothstep' | 'straight' | 'bezier';
  label: string;
  dashed: boolean;
}

export interface ExtractedDocContent {
  nodes: ExtractedCanvasNode[];
  edges: ExtractedCanvasEdge[];
  revision: string;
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

function toContextNodes(nodes: ExtractedCanvasNode[]): AICanvasNodeContext[] {
  return nodes.map((n) => {
    const position = { x: Math.round(n.x), y: Math.round(n.y) };
    const dimensions = { width: Math.round(n.width), height: Math.round(n.height) };
    switch (n.type) {
      case 'sticky':
        return {
          id: n.id,
          type: 'sticky',
          content: n.content ?? '',
          tone: n.tone ?? 'butter',
          position,
          dimensions,
        };
      case 'text':
        return {
          id: n.id,
          type: 'text',
          content: n.content ?? '',
          position,
          dimensions,
        };
      case 'diagram':
        return {
          id: n.id,
          type: 'diagram',
          title: n.title ?? 'Untitled component',
          description: n.description ?? '',
          ...(n.tag ? { tag: n.tag } : {}),
          position,
          dimensions,
        };
      case 'shape':
        return {
          id: n.id,
          type: 'shape',
          shapeKind: n.shapeKind ?? 'rectangle',
          label: n.label ?? '',
          position,
          dimensions,
        };
    }
  });
}

function toContextEdges(edges: ExtractedCanvasEdge[]): AICanvasEdgeContext[] {
  return edges.map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    type: e.type,
    ...(e.label ? { label: e.label } : {}),
  }));
}

/**
 * Extracts canonical nodes, edges, and deterministic revision fingerprint from a Y.Doc
 * without mutating the source document (reads from an isolated encoded clone).
 */
export function extractCanvasFromYDoc(doc: Y.Doc): ExtractedDocContent {
  const clone = new Y.Doc({ gc: true });
  try {
    const encoded = Y.encodeStateAsUpdate(doc);
    if (encoded.byteLength > 0) {
      Y.applyUpdate(clone, encoded);
    }

    const nodesMap = clone.getMap<Y.Map<unknown>>('nodes');
    const edgesMap = clone.getMap<Y.Map<unknown>>('edges');

    const nodes: ExtractedCanvasNode[] = [];
    nodesMap.forEach((nodeMap, key) => {
      if (!(nodeMap instanceof Y.Map)) return;
      const type = nodeMap.get('type');
      if (type !== 'sticky' && type !== 'text' && type !== 'diagram' && type !== 'shape') {
        return;
      }

      const id = readString(nodeMap, 'id', key);
      const createdAt = readString(nodeMap, 'createdAt', new Date(0).toISOString());
      const updatedAt = readString(nodeMap, 'updatedAt', createdAt);
      const createdBy = readString(nodeMap, 'createdBy') || undefined;

      const base: ExtractedCanvasNode = {
        id,
        type,
        x: readNumber(nodeMap, 'x', 0),
        y: readNumber(nodeMap, 'y', 0),
        width: Math.max(48, readNumber(nodeMap, 'width', 200)),
        height: Math.max(40, readNumber(nodeMap, 'height', 120)),
        createdAt,
        updatedAt,
        ...(createdBy ? { createdBy } : {}),
      };

      if (type === 'sticky') {
        const rawTone = readString(nodeMap, 'tone', 'butter');
        base.tone =
          rawTone === 'sage' || rawTone === 'clay' || rawTone === 'stone' ? rawTone : 'butter';
        base.content = readYTextOrString(nodeMap, 'content');
      } else if (type === 'text') {
        base.content = readYTextOrString(nodeMap, 'content');
      } else if (type === 'diagram') {
        base.title = readYTextOrString(nodeMap, 'title', 'Untitled component');
        base.description = readYTextOrString(nodeMap, 'description');
        const tag = readString(nodeMap, 'tag');
        if (tag) base.tag = tag;
      } else if (type === 'shape') {
        const rawKind = readString(nodeMap, 'shapeKind', 'rectangle');
        base.shapeKind = rawKind === 'circle' ? 'circle' : 'rectangle';
        base.label = readYTextOrString(nodeMap, 'label');
      }

      nodes.push(base);
    });
    nodes.sort((a, b) => a.id.localeCompare(b.id));

    const validNodeIds = new Set(nodes.map((n) => n.id));
    const edges: ExtractedCanvasEdge[] = [];
    edgesMap.forEach((edgeMap, key) => {
      if (!(edgeMap instanceof Y.Map)) return;
      const source = readString(edgeMap, 'source');
      const target = readString(edgeMap, 'target');
      if (!source || !target || source === target) return;
      if (!validNodeIds.has(source) || !validNodeIds.has(target)) return;

      const rawType = readString(edgeMap, 'type', 'smoothstep');
      const type: ExtractedCanvasEdge['type'] =
        rawType === 'straight' || rawType === 'bezier' ? rawType : 'smoothstep';
      const sourceHandle = edgeMap.get('sourceHandle');
      const targetHandle = edgeMap.get('targetHandle');

      edges.push({
        id: readString(edgeMap, 'id', key),
        source,
        target,
        sourceHandle: typeof sourceHandle === 'string' ? sourceHandle : null,
        targetHandle: typeof targetHandle === 'string' ? targetHandle : null,
        type,
        label: readYTextOrString(edgeMap, 'label'),
        dashed: edgeMap.get('dashed') === true,
      });
    });
    edges.sort((a, b) => a.id.localeCompare(b.id));

    const revision = computeCanvasRevisionFingerprint(
      toContextNodes(nodes),
      toContextEdges(edges)
    );

    return { nodes, edges, revision };
  } finally {
    clone.destroy();
  }
}

export function decodeSnapshotBytes(bytes: Uint8Array): ExtractedDocContent {
  const tempDoc = new Y.Doc({ gc: true });
  try {
    if (bytes.byteLength > 0) {
      Y.applyUpdate(tempDoc, bytes);
    }
    return extractCanvasFromYDoc(tempDoc);
  } finally {
    tempDoc.destroy();
  }
}

function replaceYText(map: Y.Map<unknown>, key: string, targetValue: string): void {
  const existing = map.get(key);
  if (existing instanceof Y.Text) {
    const current = existing.toString();
    if (current === targetValue) return;
    if (current.length > 0) {
      existing.delete(0, current.length);
    }
    if (targetValue.length > 0) {
      existing.insert(0, targetValue);
    }
  } else {
    map.set(key, new Y.Text(targetValue));
  }
}

function buildFreshNodeYMap(node: ExtractedCanvasNode): Y.Map<unknown> {
  const nodeMap = new Y.Map<unknown>();
  nodeMap.set('id', node.id);
  nodeMap.set('type', node.type);
  nodeMap.set('x', node.x);
  nodeMap.set('y', node.y);
  nodeMap.set('width', node.width);
  nodeMap.set('height', node.height);
  nodeMap.set('createdAt', node.createdAt);
  nodeMap.set('updatedAt', node.updatedAt);
  if (node.createdBy) {
    nodeMap.set('createdBy', node.createdBy);
  }

  if (node.type === 'sticky') {
    nodeMap.set('content', new Y.Text(node.content ?? ''));
    nodeMap.set('tone', node.tone ?? 'butter');
  } else if (node.type === 'text') {
    nodeMap.set('content', new Y.Text(node.content ?? ''));
  } else if (node.type === 'diagram') {
    nodeMap.set('title', new Y.Text(node.title ?? 'Untitled component'));
    nodeMap.set('description', new Y.Text(node.description ?? ''));
    if (node.tag) nodeMap.set('tag', node.tag);
  } else if (node.type === 'shape') {
    nodeMap.set('shapeKind', node.shapeKind ?? 'rectangle');
    nodeMap.set('label', new Y.Text(node.label ?? ''));
  }

  return nodeMap;
}

function buildFreshEdgeYMap(edge: ExtractedCanvasEdge): Y.Map<unknown> {
  const edgeMap = new Y.Map<unknown>();
  edgeMap.set('id', edge.id);
  edgeMap.set('source', edge.source);
  edgeMap.set('target', edge.target);
  edgeMap.set('sourceHandle', edge.sourceHandle);
  edgeMap.set('targetHandle', edge.targetHandle);
  edgeMap.set('type', edge.type);
  edgeMap.set('label', new Y.Text(edge.label));
  if (edge.dashed) {
    edgeMap.set('dashed', true);
  }
  return edgeMap;
}

/**
 * Performs genuine CRDT-safe canvas restoration by generating forward Yjs mutations inside
 * ONE coordinated transaction on the live shared Y.Doc so all connected replicas converge:
 *  - Deletes edges absent from the target snapshot
 *  - Deletes nodes absent from the target snapshot (removing newer post-snapshot objects)
 *  - Restores missing target nodes & updates modified target node fields/Y.Text
 *  - Recreates/updates target edges
 */
export function applySnapshotDiffToYDoc(
  liveDoc: Y.Doc,
  target: Pick<ExtractedDocContent, 'nodes' | 'edges'>,
  metadata: { roomId: string; restoredFromSnapshotId: string }
): void {
  const nodesMap = liveDoc.getMap<Y.Map<unknown>>('nodes');
  const edgesMap = liveDoc.getMap<Y.Map<unknown>>('edges');
  const metadataMap = liveDoc.getMap<unknown>('metadata');

  const targetNodeMap = new Map(target.nodes.map((n) => [n.id, n]));
  const targetEdgeMap = new Map(target.edges.map((e) => [e.id, e]));
  const now = new Date().toISOString();

  liveDoc.transact(() => {
    // 1. Remove edges not present in target snapshot
    const edgesToDelete: string[] = [];
    edgesMap.forEach((_val, edgeId) => {
      if (!targetEdgeMap.has(edgeId)) {
        edgesToDelete.push(edgeId);
      }
    });
    for (const edgeId of edgesToDelete) {
      edgesMap.delete(edgeId);
    }

    // 2. Remove nodes not present in target snapshot
    const nodesToDelete: string[] = [];
    nodesMap.forEach((_val, nodeId) => {
      if (!targetNodeMap.has(nodeId)) {
        nodesToDelete.push(nodeId);
      }
    });
    for (const nodeId of nodesToDelete) {
      nodesMap.delete(nodeId);
    }

    // 3. Restore missing target nodes and update existing ones in place
    for (const targetNode of target.nodes) {
      const existing = nodesMap.get(targetNode.id);
      if (!(existing instanceof Y.Map) || existing.get('type') !== targetNode.type) {
        nodesMap.set(targetNode.id, buildFreshNodeYMap(targetNode));
        continue;
      }

      if (existing.get('x') !== targetNode.x) existing.set('x', targetNode.x);
      if (existing.get('y') !== targetNode.y) existing.set('y', targetNode.y);
      if (existing.get('width') !== targetNode.width) existing.set('width', targetNode.width);
      if (existing.get('height') !== targetNode.height) existing.set('height', targetNode.height);
      if (existing.get('createdAt') !== targetNode.createdAt) {
        existing.set('createdAt', targetNode.createdAt);
      }
      existing.set('updatedAt', targetNode.updatedAt);

      if (targetNode.type === 'sticky') {
        replaceYText(existing, 'content', targetNode.content ?? '');
        if (existing.get('tone') !== (targetNode.tone ?? 'butter')) {
          existing.set('tone', targetNode.tone ?? 'butter');
        }
      } else if (targetNode.type === 'text') {
        replaceYText(existing, 'content', targetNode.content ?? '');
      } else if (targetNode.type === 'diagram') {
        replaceYText(existing, 'title', targetNode.title ?? 'Untitled component');
        replaceYText(existing, 'description', targetNode.description ?? '');
        if (targetNode.tag) {
          if (existing.get('tag') !== targetNode.tag) existing.set('tag', targetNode.tag);
        } else if (existing.has('tag')) {
          existing.delete('tag');
        }
      } else if (targetNode.type === 'shape') {
        if (existing.get('shapeKind') !== (targetNode.shapeKind ?? 'rectangle')) {
          existing.set('shapeKind', targetNode.shapeKind ?? 'rectangle');
        }
        replaceYText(existing, 'label', targetNode.label ?? '');
      }
    }

    // 4. Restore missing target edges and update existing edges
    for (const targetEdge of target.edges) {
      const existing = edgesMap.get(targetEdge.id);
      if (!(existing instanceof Y.Map)) {
        edgesMap.set(targetEdge.id, buildFreshEdgeYMap(targetEdge));
        continue;
      }

      if (existing.get('source') !== targetEdge.source) existing.set('source', targetEdge.source);
      if (existing.get('target') !== targetEdge.target) existing.set('target', targetEdge.target);
      if (existing.get('sourceHandle') !== targetEdge.sourceHandle) {
        existing.set('sourceHandle', targetEdge.sourceHandle);
      }
      if (existing.get('targetHandle') !== targetEdge.targetHandle) {
        existing.set('targetHandle', targetEdge.targetHandle);
      }
      if (existing.get('type') !== targetEdge.type) existing.set('type', targetEdge.type);
      replaceYText(existing, 'label', targetEdge.label);
      if (targetEdge.dashed) {
        if (existing.get('dashed') !== true) existing.set('dashed', true);
      } else if (existing.has('dashed')) {
        existing.delete('dashed');
      }
    }

    metadataMap.set('roomId', metadata.roomId);
    metadataMap.set('updatedAt', now);
    metadataMap.set('restoredFromSnapshotId', metadata.restoredFromSnapshotId);
  }, SNAPSHOT_RESTORE_ORIGIN);
}
