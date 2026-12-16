import crypto from 'node:crypto';
import { buildGenerateCanvasPrompt } from '../ai.prompts.js';
import {
  generatedCanvasJsonSchema,
  rawGeneratedCanvasSchema,
  validateGeneratedCanvasSemantics,
  type RawGeneratedCanvasData,
} from '../ai.schemas.js';
import type {
  AICanvasEdgeType,
  AICanvasNodeType,
  AIShapeKind,
  AIStickyTone,
  CanvasBoundingBox,
  NormalizedCanvasContext,
} from '../canvas-context.types.js';
import type { StructuredAIProvider } from '../gemini.client.js';
import { runStructuredOperation } from './run-structured.js';

export interface ProposedCanvasNode {
  id: string;
  type: AICanvasNodeType;
  position: { x: number; y: number };
  dimensions: { width: number; height: number };
  data:
    | { content: string; tone: AIStickyTone }
    | { content: string }
    | { title: string; description: string; tag?: string }
    | { shapeKind: AIShapeKind; label: string };
  style?: { tone?: AIStickyTone };
}

export interface ProposedCanvasEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle: string | null;
  targetHandle: string | null;
  type: AICanvasEdgeType;
  label?: string;
  style?: { dashed?: boolean };
}

export interface CanvasProposalPayload {
  proposalId: string;
  title: string;
  summary: string;
  nodes: ProposedCanvasNode[];
  edges: ProposedCanvasEdge[];
}

const MIN_COORD = -4000;
const MAX_COORD = 4000;

export function clampCoord(value: number): number {
  return Math.max(MIN_COORD, Math.min(MAX_COORD, Math.round(value)));
}

export function computeProposalOrigin(bounds: CanvasBoundingBox | null): { x: number; y: number } {
  if (!bounds) {
    return { x: 80, y: 80 };
  }
  // Place new proposals neatly to the right of existing canvas objects without overlap
  const candidateX = bounds.maxX + 120;
  if (candidateX <= 2200) {
    return { x: clampCoord(candidateX), y: clampCoord(bounds.minY) };
  }
  return { x: clampCoord(bounds.minX), y: clampCoord(bounds.maxY + 120) };
}

function getDefaultDimensions(
  type: AICanvasNodeType,
  shapeKind?: AIShapeKind
): { width: number; height: number } {
  switch (type) {
    case 'sticky':
      return { width: 228, height: 152 };
    case 'text':
      return { width: 256, height: 76 };
    case 'diagram':
      return { width: 248, height: 118 };
    case 'shape':
      return shapeKind === 'circle' ? { width: 140, height: 140 } : { width: 192, height: 112 };
  }
}

export function layoutGeneratedCanvas(
  raw: RawGeneratedCanvasData,
  existingBounds: CanvasBoundingBox | null
): CanvasProposalPayload {
  const origin = computeProposalOrigin(existingBounds);
  const proposalId = `prop_${crypto.randomUUID().slice(0, 12)}`;
  const idMap = new Map<string, string>();

  // Assign nodes into lanes (columns) deterministically
  const hasExplicitLanes = raw.nodes.some((n) => typeof n.lane === 'number');
  const columns = new Map<number, typeof raw.nodes>();

  raw.nodes.forEach((node, index) => {
    const lane = hasExplicitLanes ? (node.lane ?? 0) : index % 3;
    const bucket = columns.get(lane) ?? [];
    bucket.push(node);
    columns.set(lane, bucket);
  });

  const sortedLanes = Array.from(columns.keys()).sort((a, b) => a - b);
  const colSpacing = 344;
  const rowGap = 44;

  const nodes: ProposedCanvasNode[] = [];
  const laneMap = new Map<string, number>();

  sortedLanes.forEach((lane, colIdx) => {
    const items = [...(columns.get(lane) ?? [])].sort(
      (a, b) => (a.order ?? 0) - (b.order ?? 0) || a.tempId.localeCompare(b.tempId)
    );

    let cursorY = origin.y;
    const colX = clampCoord(origin.x + colIdx * colSpacing);

    for (const item of items) {
      const id = `node_ai_${crypto.randomUUID().slice(0, 10)}`;
      idMap.set(item.tempId, id);
      laneMap.set(id, colIdx);
      const dims = getDefaultDimensions(item.type, item.shapeKind);
      const position = { x: colX, y: clampCoord(cursorY) };
      cursorY += dims.height + rowGap;

      switch (item.type) {
        case 'sticky': {
          const tone: AIStickyTone = item.tone ?? 'butter';
          nodes.push({
            id,
            type: 'sticky',
            position,
            dimensions: dims,
            data: { content: (item.content ?? '').slice(0, 500), tone },
            style: { tone },
          });
          break;
        }
        case 'text': {
          nodes.push({
            id,
            type: 'text',
            position,
            dimensions: dims,
            data: { content: (item.content ?? '').slice(0, 500) },
          });
          break;
        }
        case 'diagram': {
          nodes.push({
            id,
            type: 'diagram',
            position,
            dimensions: dims,
            data: {
              title: (item.title ?? 'Component').slice(0, 140),
              description: (item.description ?? '').slice(0, 360),
              ...(item.tag ? { tag: item.tag.slice(0, 48) } : {}),
            },
          });
          break;
        }
        case 'shape': {
          const shapeKind: AIShapeKind = item.shapeKind === 'circle' ? 'circle' : 'rectangle';
          nodes.push({
            id,
            type: 'shape',
            position,
            dimensions: dims,
            data: {
              shapeKind,
              label: (item.label ?? '').slice(0, 120),
            },
          });
          break;
        }
      }
    }
  });

  const edges: ProposedCanvasEdge[] = [];
  for (const rawEdge of raw.edges) {
    const source = idMap.get(rawEdge.sourceTempId);
    const target = idMap.get(rawEdge.targetTempId);
    if (!source || !target || source === target) continue;

    const srcCol = laneMap.get(source) ?? 0;
    const tgtCol = laneMap.get(target) ?? 0;
    const sourceHandle = srcCol < tgtCol ? 'right' : srcCol > tgtCol ? 'left' : 'bottom';
    const targetHandle = srcCol < tgtCol ? 'left' : srcCol > tgtCol ? 'right' : 'top';

    edges.push({
      id: `edge_ai_${crypto.randomUUID().slice(0, 10)}`,
      source,
      target,
      sourceHandle,
      targetHandle,
      type: rawEdge.type ?? 'smoothstep',
      ...(rawEdge.label ? { label: rawEdge.label.slice(0, 80) } : {}),
      ...(rawEdge.dashed ? { style: { dashed: true } } : {}),
    });
  }

  return {
    proposalId,
    title: raw.title,
    summary: raw.summary,
    nodes,
    edges,
  };
}

export async function runGenerateCanvasOperation(
  provider: StructuredAIProvider,
  context: NormalizedCanvasContext,
  prompt: string
): Promise<{ data: CanvasProposalPayload; model: string; attempts: number }> {
  const built = buildGenerateCanvasPrompt(context, prompt);

  const result = await runStructuredOperation({
    provider,
    operation: 'generate-canvas',
    systemInstruction: built.systemInstruction,
    input: built.input,
    jsonSchema: generatedCanvasJsonSchema,
    zodSchema: rawGeneratedCanvasSchema,
    semanticValidator: (parsed) => validateGeneratedCanvasSemantics(parsed),
  });

  return {
    data: layoutGeneratedCanvas(result.data, context.bounds),
    model: result.model,
    attempts: result.attempts,
  };
}
