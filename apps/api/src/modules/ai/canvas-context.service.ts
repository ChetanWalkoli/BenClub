import * as Y from 'yjs';
import { env } from '../../config/env.js';
import { Workspace } from '../../models/workspace.model.js';
import { NotFoundError } from '../../utils/errors.js';
import type { RoomPersistenceHook } from '../collaboration/collaboration.types.js';
import { MongoRoomPersistence } from '../collaboration/persistence/mongo-room-persistence.js';
import { AIContextLimitError, AIEmptyCanvasError } from './ai.errors.js';
import type {
  AICanvasEdgeContext,
  AICanvasEdgeType,
  AICanvasNodeContext,
  AICanvasNodeType,
  AIShapeKind,
  AIStickyTone,
  CanvasBoundingBox,
  NormalizedCanvasContext,
} from './canvas-context.types.js';

export const MAX_CANVAS_TEXT_CHARS = 60_000;

export interface CanvasContextServiceOptions {
  getActiveRoomDoc?: (roomId: string) => Y.Doc | null;
  persistence?: RoomPersistenceHook;
  maxNodes?: number;
  maxEdges?: number;
  maxTextChars?: number;
}

export interface ExtractContextOptions {
  allowEmpty?: boolean;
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

function readNodeFromYMap(key: string, nodeMap: Y.Map<unknown>): AICanvasNodeContext | null {
  const type = nodeMap.get('type') as AICanvasNodeType | undefined;
  if (type !== 'sticky' && type !== 'text' && type !== 'diagram' && type !== 'shape') {
    return null;
  }

  const id = readString(nodeMap, 'id', key);
  const position = {
    x: Math.round(readNumber(nodeMap, 'x', 0)),
    y: Math.round(readNumber(nodeMap, 'y', 0)),
  };
  const dimensions = {
    width: Math.max(48, Math.round(readNumber(nodeMap, 'width', 200))),
    height: Math.max(40, Math.round(readNumber(nodeMap, 'height', 120))),
  };

  switch (type) {
    case 'sticky': {
      const rawTone = readString(nodeMap, 'tone', 'butter');
      const tone: AIStickyTone =
        rawTone === 'sage' || rawTone === 'clay' || rawTone === 'stone' ? rawTone : 'butter';
      return {
        id,
        type: 'sticky',
        content: readYTextOrString(nodeMap, 'content'),
        tone,
        position,
        dimensions,
      };
    }
    case 'text':
      return {
        id,
        type: 'text',
        content: readYTextOrString(nodeMap, 'content'),
        position,
        dimensions,
      };
    case 'diagram': {
      const tag = readString(nodeMap, 'tag') || undefined;
      return {
        id,
        type: 'diagram',
        title: readYTextOrString(nodeMap, 'title', 'Untitled component'),
        description: readYTextOrString(nodeMap, 'description'),
        ...(tag ? { tag } : {}),
        position,
        dimensions,
      };
    }
    case 'shape': {
      const rawKind = readString(nodeMap, 'shapeKind', 'rectangle');
      const shapeKind: AIShapeKind = rawKind === 'circle' ? 'circle' : 'rectangle';
      return {
        id,
        type: 'shape',
        shapeKind,
        label: readYTextOrString(nodeMap, 'label'),
        position,
        dimensions,
      };
    }
  }
}

function readEdgeFromYMap(key: string, edgeMap: Y.Map<unknown>): AICanvasEdgeContext | null {
  const source = readString(edgeMap, 'source');
  const target = readString(edgeMap, 'target');
  if (!source || !target || source === target) return null;

  const rawType = readString(edgeMap, 'type', 'smoothstep');
  const type: AICanvasEdgeType =
    rawType === 'straight' || rawType === 'bezier' ? rawType : 'smoothstep';
  const label = readYTextOrString(edgeMap, 'label');

  return {
    id: readString(edgeMap, 'id', key),
    source,
    target,
    type,
    ...(label ? { label } : {}),
  };
}

/**
 * Deterministic dual-32-bit FNV-1a hex fingerprint shared identically between backend
 * `CanvasContextService` and frontend `computeCanvasRevision` for stale-context detection.
 */
function dualFnv1aHex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;

  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code + ((i & 0xff) << 1);
    h2 = Math.imul(h2, 0x85ebca6b);
  }

  const p1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const p2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `rev_${p1}${p2}`;
}

export function computeCanvasRevisionFingerprint(
  nodes: AICanvasNodeContext[],
  edges: AICanvasEdgeContext[]
): string {
  const canonicalNodes = [...nodes]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((node) => {
      const base = {
        id: node.id,
        type: node.type,
        x: Math.round(node.position.x),
        y: Math.round(node.position.y),
      };
      switch (node.type) {
        case 'sticky':
          return { ...base, content: node.content, tone: node.tone };
        case 'text':
          return { ...base, content: node.content };
        case 'diagram':
          return {
            ...base,
            title: node.title,
            description: node.description,
            tag: node.tag ?? '',
          };
        case 'shape':
          return { ...base, shapeKind: node.shapeKind, label: node.label };
      }
    });

  const canonicalEdges = [...edges]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      type: edge.type,
      label: edge.label ?? '',
    }));

  return dualFnv1aHex(JSON.stringify({ nodes: canonicalNodes, edges: canonicalEdges }));
}

function measureNodeTextLength(node: AICanvasNodeContext): number {
  switch (node.type) {
    case 'sticky':
    case 'text':
      return node.content.length;
    case 'diagram':
      return node.title.length + node.description.length + (node.tag?.length ?? 0);
    case 'shape':
      return node.label.length;
  }
}

function computeBounds(nodes: AICanvasNodeContext[]): CanvasBoundingBox | null {
  if (nodes.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const node of nodes) {
    minX = Math.min(minX, node.position.x);
    minY = Math.min(minY, node.position.y);
    maxX = Math.max(maxX, node.position.x + node.dimensions.width);
    maxY = Math.max(maxY, node.position.y + node.dimensions.height);
  }

  return { minX, minY, maxX, maxY };
}

/**
 * Authoritatively extracts a read-only, normalized canvas context from the backend's
 * real Yjs document (either active collaboration room or MongoDB persisted reconstruction).
 *
 * Never trusts client-submitted canvas JSON and never mutates the live shared Y.Doc.
 */
export class CanvasContextService {
  private readonly getActiveRoomDoc?: (roomId: string) => Y.Doc | null;
  private readonly persistence: RoomPersistenceHook;
  private readonly maxNodes: number;
  private readonly maxEdges: number;
  private readonly maxTextChars: number;

  constructor(options: CanvasContextServiceOptions = {}) {
    this.getActiveRoomDoc = options.getActiveRoomDoc;
    this.persistence = options.persistence ?? new MongoRoomPersistence();
    this.maxNodes = options.maxNodes ?? env.AI_MAX_CANVAS_NODES;
    this.maxEdges = options.maxEdges ?? env.AI_MAX_CANVAS_EDGES;
    this.maxTextChars = options.maxTextChars ?? MAX_CANVAS_TEXT_CHARS;
  }

  public async extractContext(
    workspaceId: string,
    options: ExtractContextOptions = {}
  ): Promise<NormalizedCanvasContext> {
    const workspace = await Workspace.findById(workspaceId)
      .select('_id name collaborationRoomId')
      .lean();

    if (!workspace) {
      throw new NotFoundError('Workspace not found');
    }

    const roomId = workspace.collaborationRoomId;
    const activeDoc = this.getActiveRoomDoc?.(roomId) ?? null;

    // Always read from an isolated temporary Y.Doc clone so live room state can never be mutated
    const tempDoc = new Y.Doc({ gc: true });
    const source: 'active-room' | 'persisted-doc' = activeDoc ? 'active-room' : 'persisted-doc';

    try {
      if (activeDoc) {
        const encoded = Y.encodeStateAsUpdate(activeDoc);
        if (encoded.byteLength > 0) {
          Y.applyUpdate(tempDoc, encoded);
        }
      } else {
        await this.persistence.loadDocument(roomId, tempDoc);
      }

      const nodesMap = tempDoc.getMap<Y.Map<unknown>>('nodes');
      const edgesMap = tempDoc.getMap<Y.Map<unknown>>('edges');

      const nodes: AICanvasNodeContext[] = [];
      nodesMap.forEach((nodeMap, key) => {
        if (!(nodeMap instanceof Y.Map)) return;
        const parsed = readNodeFromYMap(key, nodeMap);
        if (parsed) nodes.push(parsed);
      });
      nodes.sort((a, b) => a.id.localeCompare(b.id));

      const nodeIds = new Set(nodes.map((n) => n.id));
      const edges: AICanvasEdgeContext[] = [];
      edgesMap.forEach((edgeMap, key) => {
        if (!(edgeMap instanceof Y.Map)) return;
        const parsed = readEdgeFromYMap(key, edgeMap);
        if (parsed && nodeIds.has(parsed.source) && nodeIds.has(parsed.target)) {
          edges.push(parsed);
        }
      });
      edges.sort((a, b) => a.id.localeCompare(b.id));

      if (!options.allowEmpty && nodes.length === 0) {
        throw new AIEmptyCanvasError();
      }

      if (nodes.length > this.maxNodes) {
        throw new AIContextLimitError(
          `This canvas has ${nodes.length} objects, which exceeds the AI limit of ${this.maxNodes} objects. Split ideas across smaller workspaces or remove redundant items before retrying.`,
          {
            nodes: [`Found ${nodes.length} nodes (maximum ${this.maxNodes})`],
          }
        );
      }

      if (edges.length > this.maxEdges) {
        throw new AIContextLimitError(
          `This canvas has ${edges.length} connectors, which exceeds the AI limit of ${this.maxEdges} connectors. Simplify the diagram before retrying.`,
          {
            edges: [`Found ${edges.length} edges (maximum ${this.maxEdges})`],
          }
        );
      }

      const totalTextChars =
        nodes.reduce((sum, node) => sum + measureNodeTextLength(node), 0) +
        edges.reduce((sum, edge) => sum + (edge.label?.length ?? 0), 0);

      if (totalTextChars > this.maxTextChars) {
        throw new AIContextLimitError(
          `Canvas text (${totalTextChars.toLocaleString()} characters) exceeds the AI context limit of ${this.maxTextChars.toLocaleString()} characters. Condense lengthy notes or split this board into smaller workspaces.`,
          {
            text: [`Found ${totalTextChars} characters (maximum ${this.maxTextChars})`],
          }
        );
      }

      const revision = computeCanvasRevisionFingerprint(nodes, edges);

      return {
        workspace: {
          id: workspace._id.toString(),
          name: workspace.name,
        },
        roomId,
        source,
        revision,
        stats: {
          nodeCount: nodes.length,
          edgeCount: edges.length,
          totalTextChars,
        },
        bounds: computeBounds(nodes),
        nodes,
        edges,
      };
    } finally {
      tempDoc.destroy();
    }
  }
}
